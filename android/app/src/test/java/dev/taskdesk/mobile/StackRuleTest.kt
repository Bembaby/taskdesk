package dev.taskdesk.mobile

import dev.taskdesk.mobile.api.ChatEvent
import dev.taskdesk.mobile.api.StackCard
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The decision stack: every case of web/stack.cases.json (the test resources include web/), the cases web/stack.test.ts
 *  and ios/TaskdeskTests/StackTests.swift run too. */
class StackRuleTest {
    private val json = Json { ignoreUnknownKeys = true }
    private val file = json.parseToJsonElement(javaClass.classLoader!!.getResource("stack.cases.json")!!.readText()).jsonObject
    private val cards = json.decodeFromJsonElement(ListSerializer(StackCard.serializer()), file["stack"]!!.jsonObject["cards"]!!)

    private fun text(s: String?): JsonElement = if (s == null) JsonNull else JsonPrimitive(s)
    private fun list(l: List<String>): JsonElement = JsonArray(l.map { JsonPrimitive(it) })
    private fun strs(e: JsonElement?): List<String> = if (e == null || e is JsonNull) emptyList() else e.jsonArray.map { it.jsonPrimitive.content }
    private fun str(e: JsonElement?): String? = if (e == null || e is JsonNull) null else e.jsonPrimitive.content

    @Test
    fun everyCase() {
        val cases = file["cases"]!!.jsonArray
        assertTrue(cases.size >= 20)
        for (c in cases) {
            val o = c.jsonObject
            val name = o["name"]!!.jsonPrimitive.content
            val card = str(o["card"])?.let { id -> cards.first { it.id == id } }
            val skipped = strs(o["skipped"])
            val got: JsonElement = when (val fn = o["fn"]!!.jsonPrimitive.content) {
                "queueOf" -> list(Stacks.queue(cards, skipped))
                "currentOf" -> text(Stacks.current(cards, skipped, str(o["at"]))?.id)
                "nextAfter" -> text(Stacks.next(cards, skipped, str(o["from"])))
                "previousOf" -> text(Stacks.previous(cards, str(o["from"])))
                "waitsFor" -> list(Stacks.waitsFor(cards, card!!))
                "countsOf" -> Stacks.counts(cards).let { n ->
                    buildJsonObject { put("total", n.total); put("waiting", n.waiting); put("decided", n.decided); put("running", n.running); put("done", n.done); put("failed", n.failed); put("withdrawn", n.withdrawn) }
                }
                "positionOf" -> Stacks.position(cards, card!!.id).let { (n, of) -> buildJsonObject { put("n", n); put("of", of) } }
                "stackLine" -> text(Stacks.line(cards))
                "undoKind" -> text(Stacks.undoKind(card!!))
                "openStackOf" -> text(Stacks.openStack(json.decodeFromJsonElement(ListSerializer(ChatEvent.serializer()), o["events"]!!))?.id)
                else -> error("unknown fn $fn")
            }
            assertEquals(name, o["want"], got)
        }
    }
}
