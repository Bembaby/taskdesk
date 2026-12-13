package dev.taskdesk.mobile

import dev.taskdesk.mobile.api.ArchivePage
import dev.taskdesk.mobile.api.TaskItem
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The list without the archive and the archive's pages (server/tasklist.ts): web/tasksync.ts's rules, as on the iPhone. */
class TaskListMergeTest {
    private fun t(id: String, status: String, updatedAt: Double) = TaskItem(id = id, status = status, updatedAt = updatedAt)

    @Test fun loadedListKeepsArchivedPages() {
        val have = listOf(t("arch", "archived", 5.0), t("back", "archived", 5.0), t("gone", "input", 5.0))
        val out = TaskListMerge.loaded(have, listOf(t("back", "input", 9.0)))
        assertEquals(listOf("back:input", "arch:archived"), out.map { "${it.id}:${it.status}" })
    }

    @Test fun pageAddsAndReplacesOlderCopies() {
        val have = listOf(t("a", "archived", 5.0), t("b", "input", 9.0))
        val out = TaskListMerge.some(have, listOf(t("a", "archived", 6.0), t("b", "archived", 2.0), t("c", "archived", 1.0)))
        assertEquals(listOf("a:6", "b:9", "c:1"), out.map { "${it.id}:${it.updatedAt.toInt()}" })
        assertEquals(have, TaskListMerge.some(have, emptyList()))
    }

    @Test fun archivePageDecodes() {
        val json = Json { ignoreUnknownKeys = true }
        assertEquals("12_ab", json.decodeFromString(ArchivePage.serializer(), """{"tasks":[],"next":"12_ab"}""").next)
        assertNull(json.decodeFromString(ArchivePage.serializer(), """{"tasks":[],"next":null}""").next)
    }

    @Test fun mergesDeduplicateIds() {
        val dupLoaded = listOf(t("a", "input", 10.0), t("a", "input", 8.0), t("b", "input", 7.0))
        val dupHave = listOf(t("a", "archived", 6.0), t("a", "archived", 5.0), t("arch", "archived", 5.0), t("arch", "archived", 4.0))
        val merged = TaskListMerge.loaded(dupHave, dupLoaded)
        assertEquals(listOf("a:input:10", "b:input:7", "arch:archived:5"), merged.map { "${it.id}:${it.status}:${it.updatedAt.toInt()}" })

        val dupPage = listOf(t("c", "archived", 3.0), t("c", "archived", 2.0), t("a", "archived", 1.0))
        val paged = TaskListMerge.some(merged + t("arch", "archived", 4.0), dupPage)
        assertEquals(listOf("a:10", "b:7", "arch:5", "c:3"), paged.map { "${it.id}:${it.updatedAt.toInt()}" })
    }
}
