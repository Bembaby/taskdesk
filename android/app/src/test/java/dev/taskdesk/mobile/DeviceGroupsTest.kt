package dev.taskdesk.mobile

import dev.taskdesk.mobile.api.MeshDevice
import dev.taskdesk.mobile.api.Place
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Every case of web/devicegroups.cases.json (the web's devicegroups.test.ts and the iPhone's DeviceGroupsTests run them too). */
class DeviceGroupsTest {
    @Test
    fun cases() {
        val file = Json.parseToJsonElement(javaClass.classLoader!!.getResource("devicegroups.cases.json")!!.readText()).jsonObject
        val cases = file["cases"]!!.jsonArray
        assertTrue(cases.size >= 6)
        for (c in cases.map { it.jsonObject }) {
            val name = c["name"]!!.jsonPrimitive.content
            val places = c["places"]!!.jsonArray.map { it.jsonObject }.map {
                Place(
                    id = it["id"]!!.jsonPrimitive.content,
                    name = it["name"]!!.jsonPrimitive.content,
                    ssh = it["ssh"]?.jsonPrimitive?.content,
                    mac = it["mac"]?.jsonPrimitive?.boolean,
                    status = Place.Status(ok = it["ok"]!!.jsonPrimitive.boolean),
                )
            }
            val devices = c["devices"]!!.jsonArray.map { it.jsonObject }.map {
                MeshDevice(
                    id = it["id"]!!.jsonPrimitive.content,
                    name = it["name"]!!.jsonPrimitive.content,
                    online = it["online"]!!.jsonPrimitive.boolean,
                    place = it["place"]?.jsonPrimitive?.content,
                )
            }
            val got = DeviceGroups.group(places, devices)
            assertEquals(name, c["server"]!!.jsonArray.map { it.jsonPrimitive.content }, got.server.map { it.id })
            val want = c["rows"]!!.jsonArray.map { it.jsonObject }
            assertEquals(name, want.size, got.rows.size)
            want.forEachIndexed { i, w ->
                val r = got.rows[i]
                assertEquals(name, w["key"]!!.jsonPrimitive.content, r.key)
                assertEquals(name, w["name"]!!.jsonPrimitive.content, r.name)
                assertEquals(name, w["device"]?.jsonPrimitive?.content?.takeIf { it != "null" }, r.device?.id)
                assertEquals(name, w["place"]?.jsonPrimitive?.content?.takeIf { it != "null" }, r.place?.id)
                assertEquals(name, w["online"]!!.jsonPrimitive.boolean, r.online)
            }
        }
    }
}
