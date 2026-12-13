import XCTest
@testable import Taskdesk

/// One Settings for every app: SettingsTree.swift against web/settings.cases.json, the same spec web/settingstree.ts and
/// the Android app's SettingsTree check. Only the entries whose `on` lists "ios" count (a group without `on` is on every
/// app).
final class SettingsTreeTests: XCTestCase {
    struct Spec: Decodable {
        struct Profile: Decodable { var id: String; var label: String; var sub: String; var on: [String] }
        struct Section: Decodable { var id: String; var label: String; var group: String; var on: [String] }
        struct Row: Decodable { var label: String; var on: [String] }
        struct Group: Decodable { var title: String; var rows: [Row]; var on: [String]? }
        var groups: [String]
        var profile: Profile
        var sections: [Section]
        var pages: [String: [Group]]
    }

    private func spec() throws -> Spec {
        let url = try XCTUnwrap(Bundle(for: SettingsTreeTests.self).url(forResource: "settings.cases", withExtension: "json"))
        return try JSONDecoder().decode(Spec.self, from: Data(contentsOf: url))
    }

    func testGroups() throws {
        XCTAssertEqual(SettingsTree.groups, try spec().groups)
    }

    func testProfile() throws {
        let p = try spec().profile
        XCTAssertTrue(p.on.contains("ios"))
        XCTAssertEqual(SettingsTree.profileId, p.id)
        XCTAssertEqual(SettingsTree.profileLabel, p.label)
        XCTAssertEqual(SettingsTree.profileSub, p.sub)
    }

    func testSections() throws {
        let want = try spec().sections.filter { $0.on.contains("ios") }.map { "\($0.id)|\($0.label)|\($0.group)" }
        XCTAssertEqual(SettingsTree.sections.map { "\($0.id)|\($0.label)|\($0.group)" }, want)
        // Every section's group is one of the groups, and the list walks them in the groups' order.
        let order = SettingsTree.groups.flatMap { SettingsTree.sections(in: $0) }.map(\.id)
        XCTAssertEqual(order, SettingsTree.sections.map(\.id))
    }

    func testPages() throws {
        let pages = try spec().pages
        XCTAssertEqual(Set(SettingsTree.pages.keys), Set(pages.keys))
        for (id, groups) in pages {
            let want = groups.filter { $0.on?.contains("ios") ?? true }
            let have = try XCTUnwrap(SettingsTree.pages[id], id)
            XCTAssertEqual(have.map(\.title), want.map(\.title), "\(id): group titles")
            for (h, w) in zip(have, want) {
                XCTAssertEqual(h.rows, w.rows.filter { $0.on.contains("ios") }.map(\.label), "\(id) › \(w.title): rows")
            }
        }
    }
}
