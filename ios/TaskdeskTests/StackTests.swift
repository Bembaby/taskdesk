import XCTest
@testable import Taskdesk

/// The decision stack: every case of web/stack.cases.json, the same cases web/stack.test.ts and the Android app's
/// StackRuleTest run.
final class StackTests: XCTestCase {
    struct File: Decodable { var stack: StackData; var cases: [Case] }
    struct StackData: Decodable { var title: String; var cards: [StackCard] }
    struct Case: Decodable {
        var name: String; var fn: String; var skipped: [String]?; var at: String?; var from: String?; var card: String?
        var events: [ChatEvent]?; var want: Want
    }
    /// `want` is a text, a list of texts, null or an object of numbers.
    enum Want: Decodable, Equatable {
        case none, text(String), list([String]), numbers([String: Int])
        init(from decoder: Decoder) throws {
            let c = try decoder.singleValueContainer()
            if c.decodeNil() { self = .none }
            else if let s = try? c.decode(String.self) { self = .text(s) }
            else if let l = try? c.decode([String].self) { self = .list(l) }
            else { self = .numbers(try c.decode([String: Int].self)) }
        }
    }

    func testCases() throws {
        let url = try XCTUnwrap(Bundle(for: StackTests.self).url(forResource: "stack.cases", withExtension: "json"))
        let file = try JSONDecoder().decode(File.self, from: Data(contentsOf: url))
        let cards = file.stack.cards
        XCTAssertGreaterThanOrEqual(file.cases.count, 20)
        let text = { (s: String?) -> Want in s.map(Want.text) ?? .none }
        for c in file.cases {
            let card = cards.first { $0.id == c.card }
            let got: Want
            switch c.fn {
            case "queueOf": got = .list(Stacks.queue(cards, skipped: c.skipped ?? []))
            case "currentOf": got = text(Stacks.current(cards, skipped: c.skipped ?? [], at: c.at)?.id)
            case "nextAfter": got = text(Stacks.next(cards, skipped: c.skipped ?? [], from: c.from))
            case "previousOf": got = text(Stacks.previous(cards, from: c.from))
            case "waitsFor": got = .list(Stacks.waitsFor(cards, try XCTUnwrap(card, c.name)))
            case "countsOf":
                let n = Stacks.counts(cards)
                got = .numbers(["total": n.total, "waiting": n.waiting, "decided": n.decided, "running": n.running, "done": n.done, "failed": n.failed, "withdrawn": n.withdrawn])
            case "positionOf":
                let p = Stacks.position(cards, c.card ?? "")
                got = .numbers(["n": p.n, "of": p.of])
            case "stackLine": got = .text(Stacks.line(cards))
            case "undoKind": got = text(Stacks.undoKind(try XCTUnwrap(card, c.name)))
            case "openStackOf": got = text(Stacks.openStack(c.events ?? [])?.id)
            default: XCTFail("unknown fn \(c.fn)"); continue
            }
            XCTAssertEqual(got, c.want, c.name)
        }
    }
}
