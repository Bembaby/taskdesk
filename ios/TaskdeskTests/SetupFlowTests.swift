import XCTest
@testable import Taskdesk

/// One setup wizard for every app (.claude/rules/setup-parity.md): SetupFlow.swift against web/setupflow.cases.json,
/// which node scripts/setup-flow-doc.mjs makes from web/setupflow.ts. The screens, every path a phone can take (each
/// step's screen, Back, the hosting company and the phase bar), the words each screen shows and their German.
final class SetupFlowTests: XCTestCase {
    struct Cases: Decodable {
        struct Phase: Decodable { var id: String; var label: String }
        struct Screen: Decodable {
            var id: String
            var code: String
            var phase: String
            var title: String
            var primary: String
            var optional: Bool
            var phone: Bool
            var words: [String]
        }
        struct Step: Decodable {
            var answers: SetupFlow.Answers
            var at: String
            var back: String?
            var connect: Bool?
            var company: String?
            var phases: String
        }
        struct Path: Decodable {
            var ctx: SetupFlow.Ctx
            var start: String
            var phases: String
            var steps: [Step]
        }
        var phone: SetupFlow.Ctx
        var phases: [Phase]
        var screens: [Screen]
        var common: [String]
        var paths: [Path]
    }

    /// Names that stay as they are in every language (no German needed, may be plain literals).
    private static let brands: Set<String> = ["Claude", "ChatGPT", "Google Gemini"]

    private func cases() throws -> Cases {
        let url = try XCTUnwrap(Bundle(for: SetupFlowTests.self).url(forResource: "setupflow.cases", withExtension: "json"))
        return try JSONDecoder().decode(Cases.self, from: Data(contentsOf: url))
    }

    func testScreens() throws {
        let c = try cases()
        XCTAssertEqual(SetupFlow.screens.map(\.id.rawValue), c.screens.map(\.id))
        for s in c.screens {
            let id = try XCTUnwrap(ScreenId(rawValue: s.id), s.id)
            let def = SetupFlow.screen(id)
            XCTAssertEqual(def.code, s.code, s.id)
            XCTAssertEqual(def.phase.rawValue, s.phase, s.id)
            XCTAssertEqual(def.title, s.title, s.id)
            XCTAssertEqual(def.primary, s.primary, s.id)
            XCTAssertEqual(def.optional, s.optional, s.id)
        }
        XCTAssertEqual(SetupFlow.phases.map(\.id.rawValue), c.phases.map(\.id))
        XCTAssertEqual(SetupFlow.phases.map(\.label), c.phases.map(\.label))
        XCTAssertEqual(SetupFlow.phone, c.phone)
    }

    func testEveryPath() throws {
        let c = try cases()
        XCTAssertGreaterThan(c.paths.count, 10)
        for (n, p) in c.paths.enumerated() {
            var ctx = p.ctx
            var f = SetupFlow.begin(ctx)
            XCTAssertEqual(f.atId, p.start, "path \(n): start")
            XCTAssertEqual(SetupFlow.bar(f, ctx), p.phases, "path \(n): phases at the start")
            for (i, s) in p.steps.enumerated() {
                let r = SetupFlow.forward(f, ctx, s.answers)
                if r.connect { ctx.onServer = true }
                f = r.flow
                let here = "path \(n) step \(i) (\(s.at))"
                XCTAssertEqual(f.atId, s.at, here)
                let backAt: String? = SetupFlow.canBack(f) ? SetupFlow.back(f).atId : nil
                XCTAssertEqual(backAt, s.back, "\(here): back")
                XCTAssertEqual(r.connect, s.connect ?? false, "\(here): connect")
                if let company = s.company { XCTAssertEqual(SetupFlow.company(f) ?? "", company, "\(here): company") }
                XCTAssertEqual(SetupFlow.bar(f, ctx), s.phases, "\(here): phases")
            }
            XCTAssertEqual(f.atId, SetupFlow.end, "path \(n) ends in the setup chat")
        }
    }

    func testRecommendedHost() {
        XCTAssertEqual(SetupFlow.recommendedHost("Europe/Berlin"), "hetzner")
        XCTAssertEqual(SetupFlow.recommendedHost("Atlantic/Canary"), "hetzner")
        XCTAssertEqual(SetupFlow.recommendedHost("America/New_York"), "digitalocean")
        XCTAssertEqual(SetupFlow.recommendedHost(nil), "digitalocean")
    }

    /// The iOS setup views (read from the checkout next to this file).
    private func sources() throws -> String {
        let ios = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
        let files = ["SetupFlow.swift", "CreateServerViews.swift", "OnboardingView.swift"]
        return try files.map { try String(contentsOf: ios.appendingPathComponent("Taskdesk").appendingPathComponent($0), encoding: .utf8) }.joined(separator: "\n")
    }

    /// Every word of the desktop wizard's phone screens shows in the iOS setup views, through tr().
    func testWordsShow() throws {
        let c = try cases()
        let src = try sources()
        var words = c.common
        for s in c.screens where s.phone { words += s.words }
        for w in words {
            let shown = src.contains("tr(\"\(w)\"") || (Self.brands.contains(w) && src.contains("\"\(w)\""))
            XCTAssertTrue(shown, "not in the iOS setup views: \(w)")
        }
    }

    /// Every title, main button, word and phase of the phone screens has German.
    func testGerman() throws {
        let c = try cases()
        let de = L10n.loadGerman(bundle: Bundle(for: Store.self))
        var keys = c.common + c.phases.map(\.label)
        for s in c.screens where s.phone { keys += [s.title, s.primary] + s.words }
        for k in keys where !Self.brands.contains(k) {
            XCTAssertNotNil(de[k], "no German for: \(k)")
        }
    }
}
