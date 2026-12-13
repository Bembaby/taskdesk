import XCTest
@testable import Taskdesk

/// Settings › Maintenance's words: every case of web/care.cases.json, the same cases web/care.test.ts and the Android app's
/// CareTest run.
final class CareTests: XCTestCase {
    struct FailureIn: Decodable { var fixedAt: Double?; var repair: CareFailure.Repair?; var report: CareFailure.Report? }
    struct Behind: Decodable { var commits: Int; var stale: Bool? }
    struct UpdateIn: Decodable {
        struct Version: Decodable { var behind: Behind? }
        var mode: String; var installed: Bool?; var auto: Bool?; var state: String?; var channel: String?; var message: String?; var version: Version?
    }
    struct Cases: Decodable {
        struct State: Decodable { var name: String; var `in`: FailureIn; var out: CareRules.Label }
        struct Kind: Decodable { var `in`: String; var out: String }
        struct Update: Decodable { var name: String; var `in`: UpdateIn; var out: CareRules.Line }
        struct Nightly: Decodable { var name: String; var `in`: CareStatus.Nightly; var now: Double; var out: String }
        struct Report: Decodable { var id: String; var label: String }
        var state: [State]
        var kind: [Kind]
        var update: [Update]
        var nightly: [Nightly]
        var reports: [Report]
    }

    private func cases() throws -> Cases {
        let url = try XCTUnwrap(Bundle(for: CareTests.self).url(forResource: "care.cases", withExtension: "json"))
        return try JSONDecoder().decode(Cases.self, from: Data(contentsOf: url))
    }

    func testStateCases() throws {
        for c in try cases().state {
            let f = CareFailure(id: "f_1", at: 1, last: 1, count: 1, kind: "run-failed", task: "t", title: "Mail", text: "Failed: x", repair: c.in.repair, fixedAt: c.in.fixedAt, report: c.in.report)
            XCTAssertEqual(CareRules.failureState(f), c.out, c.name)
        }
    }

    func testKindCases() throws {
        for c in try cases().kind { XCTAssertEqual(CareRules.kindLabel(c.in), c.out, c.in) }
    }

    func testUpdateCases() throws {
        for c in try cases().update {
            let i = c.in
            let v = i.version.map { VersionInfo(behind: $0.behind.map { VersionInfo.Behind(commits: $0.commits, stale: $0.stale) }) }
            let u = CareStatus.Update(mode: i.mode, installed: i.installed, auto: i.auto, state: i.state, channel: i.channel, message: i.message, version: v)
            XCTAssertEqual(CareRules.updateLine(u), c.out, c.name)
        }
    }

    func testNightlyCases() throws {
        for c in try cases().nightly { XCTAssertEqual(CareRules.nightlyLine(c.in, now: c.now), c.out, c.name) }
    }

    func testReportChoices() throws {
        XCTAssertEqual(CareRules.reports.map { "\($0.id)=\($0.label)" }, try cases().reports.map { "\($0.id)=\($0.label)" })
    }
}
