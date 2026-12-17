import XCTest
@testable import BloomCore

final class JoinLinkTests: XCTestCase {
    let site = URL(string: "https://bloom.example")!

    func testWebLinkEncodesTheName() {
        let url = JoinLink.web(site: site, garden: "Tuesday night club & friends + 🌷")
        XCTAssertTrue(url.absoluteString.hasPrefix("https://bloom.example/join?garden="))
        XCTAssertFalse(url.absoluteString.contains(" "))
        XCTAssertFalse(url.query?.contains("+") ?? true, "a + would read back as a space on the web")
        XCTAssertFalse(url.query?.contains("&") ?? true)
        XCTAssertEqual(JoinLink.garden(from: url), "Tuesday night club & friends + 🌷")
    }

    func testAppLinkRoundTrips() {
        let url = JoinLink.app(garden: "Zine crew")
        XCTAssertEqual(url.absoluteString, "bloom://join?garden=Zine%20crew")
        XCTAssertEqual(JoinLink.garden(from: url), "Zine crew")
    }

    func testOtherLinksAreIgnored() {
        XCTAssertNil(JoinLink.garden(from: URL(string: "bloom://join")!))
        XCTAssertNil(JoinLink.garden(from: URL(string: "bloom://join?garden=%20%20")!))
        XCTAssertNil(JoinLink.garden(from: URL(string: "bloom://today?garden=Zine")!))
        XCTAssertNil(JoinLink.garden(from: URL(string: "https://bloom.example/community?join=Zine")!))
        XCTAssertNil(JoinLink.garden(from: URL(string: "mailto:someone@example.com")!))
    }

    func testLongNamesAreCut() {
        let name = String(repeating: "a", count: 60)
        XCTAssertEqual(JoinLink.garden(from: JoinLink.app(garden: name))?.count, JoinLink.maxName)
    }
}
