"""Offline security and error-path checks; no account or model calls."""
import http.client
import json
import threading
import unittest
from unittest.mock import Mock

from server import BridgeError, CompanionServer, CodexBridge, validate_chat


class RequestBoundaryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.bridge = Mock()
        cls.bridge.account.return_value = {"ready": False, "authType": "none"}
        cls.bridge.chat.return_value = {"reply": "Example test response", "draft": True}
        cls.bridge.turn_lock = threading.Lock()
        cls.server = CompanionServer(("127.0.0.1", 0), cls.bridge)
        cls.port = cls.server.server_port
        cls.server.origin = f"http://127.0.0.1:{cls.port}"
        cls.worker = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.worker.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def request(self, method, path, data=None, headers=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=3)
        connection.request(method, path, body=data, headers=headers or {})
        response = connection.getresponse()
        body = response.read()
        result = response.status, dict(response.getheaders()), body
        connection.close()
        return result

    def session_headers(self):
        status, headers, body = self.request("GET", "/api/session")
        self.assertEqual(status, 200)
        return {"Cookie": headers["Set-Cookie"].split(";", 1)[0],
            "X-CSRF-Token": json.loads(body)["csrf"],
            "Origin": self.server.origin, "Content-Type": "application/json"}

    def test_static_page_and_csp(self):
        status, headers, body = self.request("GET", "/")
        self.assertEqual(status, 200)
        self.assertIn("frame-ancestors 'none'", headers["Content-Security-Policy"])
        self.assertIn(b"REAL AI LAB", body)

    def test_foreign_host_is_denied(self):
        self.assertEqual(self.request("GET", "/api/session", headers={"Host": "evil.example"})[0], 403)

    def test_cross_origin_is_denied(self):
        headers = self.session_headers()
        headers["Origin"] = "https://evil.example"
        self.assertEqual(self.request("POST", "/api/chat", "{}", headers)[0], 403)

    def test_missing_origin_is_denied(self):
        headers = self.session_headers()
        headers.pop("Origin")
        self.assertEqual(self.request("POST", "/api/chat", "{}", headers)[0], 403)

    def test_invalid_csrf_is_denied(self):
        headers = self.session_headers()
        headers["X-CSRF-Token"] = "wrong"
        self.assertEqual(self.request("POST", "/api/chat", "{}", headers)[0], 403)

    def test_bad_json(self):
        self.assertEqual(self.request("POST", "/api/chat", "{", self.session_headers())[0], 400)

    def test_oversized_request(self):
        headers = self.session_headers()
        self.assertEqual(self.request("POST", "/api/chat", "x" * 18001, headers)[0], 413)

    def test_no_unrestricted_file_serving(self):
        self.assertEqual(self.request("GET", "/server.py")[0], 404)
        self.assertEqual(self.request("GET", "/../README.md")[0], 404)

    def test_account_requires_session(self):
        self.assertEqual(self.request("GET", "/api/account")[0], 401)

    def test_valid_chat_and_upstream_failure(self):
        data = json.dumps({"message": "Plan a meal", "context": {"food": "vegetarian"}})
        headers = self.session_headers()
        self.assertEqual(self.request("POST", "/api/chat", data, headers)[0], 200)
        self.bridge.chat.side_effect = BridgeError("Service unavailable", 503)
        self.assertEqual(self.request("POST", "/api/chat", data, headers)[0], 503)
        self.bridge.chat.side_effect = None


class ProtocolBoundaryTests(unittest.TestCase):
    def test_message_validation(self):
        for data in ([], {}, {"message": ""}, {"message": "x" * 4001},
                     {"message": "Hi", "context": {"codexArgs": "--dangerously-bypass"}},
                     {"message": "Hi", "context": {"goal": []}}):
            with self.assertRaises(BridgeError):
                validate_chat(data)

    def test_mcp_inventory_fails_closed(self):
        bridge = CodexBridge("unused")
        bridge.model = "account-default"
        bridge.account = Mock(return_value={"ready": True})
        bridge.rpc = Mock(side_effect=[{"thread": {"id": "new"}}, {"data": [{"name": "connector"}]}, {},
            {"thread": {"id": "restricted"}}, {"data": [{"name": "connector", "runtimeStatus": "connected", "tools": {"someTool": {}}}]}, {}])
        with self.assertRaisesRegex(BridgeError, "still exposes MCP"):
            bridge.new_thread()
        params = bridge.rpc.call_args_list[0].args[1]
        self.assertEqual(params["environments"], [])
        self.assertEqual(params["dynamicTools"], [])
        self.assertTrue(params["ephemeral"])
        self.assertEqual(params["approvalPolicy"], "never")
        self.assertEqual(params["sandbox"], "read-only")

    def test_configured_mcp_is_disabled_before_turn(self):
        bridge = CodexBridge("unused")
        bridge.model = "account-default"
        bridge.account = Mock(return_value={"ready": True})
        bridge.rpc = Mock(side_effect=[{"thread": {"id": "new"}}, {"data": [{"name": "connector"}]}, {},
            {"thread": {"id": "restricted"}}, {"data": [{"name": "connector", "runtimeStatus": "disabled", "tools": {}, "resources": [], "resourceTemplates": []}]}])
        self.assertEqual(bridge.new_thread(), "restricted")
        self.assertEqual(bridge.rpc.call_args_list[3].args[1]["config"],
            {"mcp_servers": {"connector": {"enabled": False, "enabled_tools": []}}})
        self.assertTrue(all(call.args[0] != "turn/start" for call in bridge.rpc.call_args_list))


if __name__ == "__main__":
    unittest.main()
