import XCTest
@testable import Taskdesk

/// The list without the archive and the archive's pages (server/tasklist.ts, web/tasksync.ts): the same merge rules.
final class TaskListMergeTests: XCTestCase {
    private func task(_ id: String, _ status: String, _ updatedAt: Double) throws -> TaskItem {
        try JSONDecoder().decode(TaskItem.self, from: Data(#"{"id":"\#(id)","title":"T","cwd":"/tmp","status":"\#(status)","busy":false,"pending":null,"updatedAt":\#(updatedAt)}"#.utf8))
    }

    func testLoadedListKeepsArchivedPages() throws {
        let have = [try task("arch", "archived", 5), try task("back", "archived", 5), try task("gone", "input", 5)]
        let loaded = [try task("back", "input", 9)]
        let out = Store.mergeLoaded(have, loaded)
        XCTAssertEqual(out.map { "\($0.id):\($0.status)" }, ["back:input", "arch:archived"])
    }

    func testPageAddsAndReplacesOlderCopies() throws {
        let have = [try task("a", "archived", 5), try task("b", "input", 9)]
        let out = Store.mergeSome(have, [try task("a", "archived", 6), try task("b", "archived", 2), try task("c", "archived", 1)])
        XCTAssertEqual(out.map { "\($0.id):\(Int($0.updatedAt))" }, ["a:6", "b:9", "c:1"])
    }

    func testArchivePageDecodes() throws {
        let page = try JSONDecoder().decode(ArchivePage.self, from: Data(#"{"tasks":[],"next":"12_ab"}"#.utf8))
        XCTAssertEqual(page.next, "12_ab")
        XCTAssertNil(try JSONDecoder().decode(ArchivePage.self, from: Data(#"{"tasks":[],"next":null}"#.utf8)).next)
    }

    func testMergesDeduplicateIds() throws {
        let dupLoaded = [try task("a", "input", 10), try task("a", "input", 8), try task("b", "input", 7)]
        let dupHave = [try task("a", "archived", 6), try task("a", "archived", 5), try task("arch", "archived", 5), try task("arch", "archived", 4)]
        let merged = Store.mergeLoaded(dupHave, dupLoaded)
        XCTAssertEqual(merged.map { "\($0.id):\($0.status):\(Int($0.updatedAt))" }, ["a:input:10", "b:input:7", "arch:archived:5"])

        let dupPage = [try task("c", "archived", 3), try task("c", "archived", 2), try task("a", "archived", 1)]
        let paged = Store.mergeSome(merged + [try task("arch", "archived", 4)], dupPage)
        XCTAssertEqual(paged.map { "\($0.id):\(Int($0.updatedAt))" }, ["a:10", "b:7", "arch:5", "c:3"])
    }
}
