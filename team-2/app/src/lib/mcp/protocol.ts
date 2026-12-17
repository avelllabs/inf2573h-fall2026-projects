import { findTool, TOOLS, ToolInputError, type ToolContext, type ToolOutcome } from "./tools";
import type { BloomData } from "../types";

// The Model Context Protocol over plain HTTP POST (the "Streamable HTTP" transport, answering with JSON and keeping
// no session), enough for Claude, ChatGPT and other assistants to list Bloom's tools and call them.

export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

export const SERVER_INFO = { name: "bloom", title: "Bloom", version: "0.1.0" };

export const INSTRUCTIONS = [
  "Bloom is the person's garden of unfinished ideas: each idea grows through small steps, and finishing a step waters it.",
  "Start with get_today or list_ideas. Keep steps small and concrete (30 minutes or less, starting with a verb).",
  "Use the person's own words for ideas, and ask before planting or changing things they haven't asked for.",
].join(" ");

// Reads the garden, or changes it: `change` re-runs the edit on a fresh copy if the garden moved on meanwhile
export type GardenAccess = {
  read(): Promise<BloomData>;
  change(edit: (garden: BloomData) => ToolOutcome): Promise<ToolOutcome>;
};

export class GardenUnavailable extends Error {}

type Id = string | number | null;
type Message = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown };

const reply = (id: Id, result: unknown) => ({ jsonrpc: "2.0" as const, id, result });
export const failure = (id: Id, code: number, message: string) => ({ jsonrpc: "2.0" as const, id, error: { code, message } });

function idOf(message: Message): Id {
  return typeof message.id === "string" || typeof message.id === "number" ? message.id : null;
}

// Answers one JSON-RPC message. Null means it was a notification, which gets no answer.
/** What a tool call did, for the AI traces: names and outcome only, never argument values or garden content */
export type ToolCallObservation = {
  tool: string;
  readOnly: boolean;
  outcome: "ok" | "input_error" | "garden_unavailable" | "internal_error" | "unknown_tool";
  argKeys: string[];
  changedGarden: boolean;
  latencyMs: number;
};

export async function handleMessage(raw: unknown, access: GardenAccess, ctx: ToolContext, observe?: (call: ToolCallObservation) => void) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return failure(null, -32600, "Invalid request");
  const message = raw as Message;
  if (typeof message.method !== "string") {
    // A response or something else the server didn't ask for
    return "id" in message ? failure(idOf(message), -32600, "Invalid request") : null;
  }
  const isNotification = !("id" in message);
  if (isNotification) return null;
  const id = idOf(message);
  const params = (message.params && typeof message.params === "object" ? message.params : {}) as Record<string, unknown>;

  switch (message.method) {
    case "initialize": {
      const asked = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
      return reply(id, {
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return reply(id, {});
    case "tools/list":
      return reply(id, {
        tools: TOOLS.map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations: { title, ...annotations } })),
      });
    case "tools/call": {
      const started = Date.now();
      const tool = typeof params.name === "string" ? findTool(params.name) : undefined;
      const args = (params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments) ? params.arguments : {}) as Record<string, unknown>;
      const note = (outcome: ToolCallObservation["outcome"], changedGarden = false) => observe?.({
        tool: tool?.name ?? "unknown",
        readOnly: tool?.annotations.readOnlyHint ?? true,
        outcome,
        argKeys: Object.keys(args).slice(0, 12),
        changedGarden,
        latencyMs: Date.now() - started,
      });
      if (!tool) {
        note("unknown_tool");
        return failure(id, -32602, `Unknown tool: ${String(params.name)}`);
      }
      try {
        let changed = false;
        const outcome = tool.annotations.readOnlyHint
          ? tool.run(args, await access.read(), ctx)
          : await access.change((garden) => {
            const result = tool.run(args, garden, ctx);
            changed = !!result.data;
            return result;
          });
        note("ok", changed);
        return reply(id, { content: [{ type: "text", text: outcome.text }], isError: false });
      } catch (error) {
        note(error instanceof ToolInputError ? "input_error" : error instanceof GardenUnavailable ? "garden_unavailable" : "internal_error");
        // Mistakes the assistant can fix go back to it as a tool result, so it can try again
        const text = error instanceof ToolInputError || error instanceof GardenUnavailable
          ? error.message
          : "Bloom couldn't finish that. Please try again in a moment.";
        return reply(id, { content: [{ type: "text", text }], isError: true });
      }
    }
    default:
      return failure(id, -32601, `Method not found: ${message.method}`);
  }
}
