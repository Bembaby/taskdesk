package dev.taskdesk.mobile.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.taskdesk.mobile.Stacks
import dev.taskdesk.mobile.api.ChatEvent
import dev.taskdesk.mobile.api.StackCard
import dev.taskdesk.mobile.tr

/** What the stack's card does: a pick (with its note and the items left out; `failed` brings the card back when the
 *  server refuses it), and taking a decision back (or asking the agent to, once it runs). */
class StackActions(
    val pick: (stack: ChatEvent, card: StackCard, option: Int, note: String?, skip: List<Int>, failed: () -> Unit) -> Unit,
    val undo: (stack: ChatEvent, card: StackCard) -> Unit,
    val openUrl: (String) -> Unit,
)

@Composable
private fun stateColor(state: String): Color {
    val p = LocalPalette.current
    return when (state) {
        "back" -> p.warn
        "decided" -> p.inkMuted
        "running" -> p.info
        "done" -> p.live
        "failed" -> p.danger
        else -> p.surfaceStrong
    }
}

@Composable
fun StackStateTag(state: String) {
    val p = LocalPalette.current
    val quiet = state == "open" || state == "withdrawn"
    Text(
        tr(Stacks.word(state)), style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold,
        color = if (quiet) p.inkMuted else p.onInk,
        modifier = Modifier.background(if (quiet) p.bubble else stateColor(state), RoundedCornerShape(50)).padding(horizontal = 6.dp, vertical = 2.dp),
    )
}

/** The decision stack's waiting card at the end of the chat: one card at a time (docs/cards.md "Decision stack"). A tap
 *  on an option picks it and the next card shows at once; a swipe left (or Skip) decides it later, a swipe right (or
 *  Back) shows the card before; the header's Overview lists every card with its state. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun StackDockCard(stack: ChatEvent, a: StackActions) {
    val p = LocalPalette.current
    val cards = stack.cards.orEmpty()
    var skipped by rememberSaveable(stack.id) { mutableStateOf(listOf<String>()) }
    var at by rememberSaveable(stack.id) { mutableStateOf<String?>(null) }
    var plain by rememberSaveable(stack.id) { mutableStateOf(false) }
    var overview by rememberSaveable(stack.id) { mutableStateOf(false) }
    var note by rememberSaveable(stack.id) { mutableStateOf("") }
    var noteOpen by rememberSaveable(stack.id) { mutableStateOf(false) }
    var leftOut by rememberSaveable(stack.id) { mutableStateOf(listOf<Int>()) }
    val card = Stacks.current(cards, skipped, at)
    LaunchedEffect(card?.id) { note = ""; noteOpen = false; leftOut = emptyList(); plain = false }

    fun skip() {
        val c = card ?: return
        val next = Stacks.next(cards, skipped.filter { it != c.id } + c.id, c.id)
        if (Stacks.waiting(c)) skipped = skipped.filter { it != c.id } + c.id
        at = next
    }
    fun back() { at = Stacks.previous(cards, card?.id) ?: card?.id }

    Column(
        Modifier.fillMaxWidth().background(p.surface, RoundedCornerShape(12.dp)).border(1.dp, p.line, RoundedCornerShape(12.dp))
            .pointerInput(stack.id, card?.id) {
                var dx = 0f
                detectHorizontalDragGestures(onDragStart = { dx = 0f }, onDragEnd = { if (dx < -120) skip() else if (dx > 120) back() }) { _, d -> dx += d }
            }
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(stack.title ?: tr("Decisions"), fontWeight = FontWeight.SemiBold, color = p.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
            if (card != null) {
                val (n, of) = Stacks.position(cards, card.id)
                Text(tr("{n} of {of}", "n" to n, "of" to of) + " · " + tr("{n} wait", "n" to Stacks.counts(cards).waiting), style = MaterialTheme.typography.bodySmall, color = p.inkFaint, maxLines = 1)
            }
            Spacer(Modifier.weight(1f))
            TextButton(onClick = { overview = !overview }) { Text(if (overview) tr("Back to the card") else tr("Overview")) }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Stacks.shown(cards).forEach { c ->
                val cur = c.id == card?.id
                Box(
                    Modifier.size(14.dp).background(stateColor(c.state), RoundedCornerShape(3.dp))
                        .border(if (cur) 2.dp else 0.5.dp, if (cur) p.ink else p.line, RoundedCornerShape(3.dp))
                        .clickable(onClickLabel = c.id + ": " + tr(Stacks.word(c.state))) { overview = false; at = c.id },
                )
            }
        }
        when {
            overview -> StackOverview(cards) { id -> overview = false; at = id }
            card == null -> Text(tr("Every card is decided. The agent works on them; their state shows in the overview."), color = p.inkMuted, style = MaterialTheme.typography.bodyMedium)
            else -> {
                val waits = Stacks.waiting(card)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(card.id, fontFamily = GeistMono, style = MaterialTheme.typography.bodySmall, color = p.inkFaint)
                    if (!waits) StackStateTag(card.state)
                }
                if (card.state == "back" && card.note != null) Banner("↩ " + tr("Came back") + ": " + card.note, p.warn.copy(alpha = 0.14f))
                if (waits && card.changed != null) Banner("↻ " + tr("Changed by the agent") + (card.changed.why?.let { ": $it" } ?: ""), p.bubble)
                val blocked = Stacks.waitsFor(cards, card)
                if (blocked.isNotEmpty()) Banner("⏸ " + tr("Waits for {ids}. You can still decide it now.", "ids" to blocked.joinToString(", ")), p.bubble)
                Markdown(card.question, card = true)
                card.context?.takeIf { it.isNotBlank() }?.let { Markdown(it, muted = true, card = true) }
                card.links.orEmpty().forEach { l ->
                    Text(l.label, color = p.ink, fontWeight = FontWeight.Medium, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.clickable { a.openUrl(l.url) }.padding(vertical = 2.dp))
                }
                card.items?.takeIf { it.isNotEmpty() }?.let { items ->
                    Column {
                        items.forEachIndexed { i, it ->
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Checkbox(checked = i !in leftOut, enabled = waits, onCheckedChange = { on -> leftOut = if (on) leftOut - i else leftOut + i })
                                Text(it.label, color = p.ink, style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                    }
                }
                if (plain) PlainWords(card)
                if (waits) {
                    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).border(0.5.dp, p.line, RoundedCornerShape(10.dp))) {
                        card.options.forEachIndexed { k, o ->
                            if (k > 0) Box(Modifier.fillMaxWidth().background(p.line).heightIn(min = 0.5.dp, max = 0.5.dp))
                            val first = k == 0
                            Row(
                                Modifier.fillMaxWidth().background(if (first) p.ink else p.surface).clickable {
                                    val n = note.trim().ifEmpty { null }
                                    val out = leftOut
                                    val next = Stacks.next(cards, skipped, card.id)
                                    skipped = skipped - card.id
                                    at = if (next != card.id) next else null
                                    a.pick(stack, card, k, n, out) { at = card.id }
                                }.padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(if (note.isNotBlank()) tr("{label} + note", "label" to o.label) else o.label, fontWeight = FontWeight.Medium, color = if (first) p.onInk else p.ink)
                                    o.description?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = if (first) p.onInk.copy(alpha = 0.72f) else p.inkMuted) }
                                }
                                if (first) Text(tr("Recommended"), style = MaterialTheme.typography.labelSmall, color = p.onInk.copy(alpha = 0.72f))
                            }
                        }
                    }
                    if (noteOpen) OutlinedTextField(note, { note = it }, Modifier.fillMaxWidth(), placeholder = { Text(tr("A note with your pick (optional)")) }, maxLines = 4)
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(card.decision?.let { tr("Your answer: {label}", "label" to it.label) } ?: tr(Stacks.word(card.state)), color = p.ink, style = MaterialTheme.typography.bodyMedium)
                        card.note?.let { Text(it, color = p.inkMuted, style = MaterialTheme.typography.bodySmall) }
                        card.link?.let { l -> Text(l.label, color = p.ink, fontWeight = FontWeight.Medium, modifier = Modifier.clickable { a.openUrl(l.url) }) }
                        Stacks.undoKind(card)?.let { k ->
                            OutlinedButton(onClick = { a.undo(stack, card) }) { Text(if (k == "undo") tr("Change answer") else tr("Ask to undo")) }
                        }
                    }
                }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    TextButton(onClick = { plain = !plain }) { Text(if (plain) tr("Hide plain words") else tr("Plain words")) }
                    TextButton(onClick = ::skip) { Text(tr("Skip")) }
                    TextButton(onClick = ::back) { Text(tr("Back")) }
                    if (waits && !noteOpen) TextButton(onClick = { noteOpen = true }) { Text(tr("Note")) }
                }
            }
        }
    }
}

@Composable
private fun Banner(text: String, fill: Color) {
    val p = LocalPalette.current
    Text(text, style = MaterialTheme.typography.bodySmall, color = p.ink, modifier = Modifier.fillMaxWidth().background(fill, RoundedCornerShape(8.dp)).padding(horizontal = 10.dp, vertical = 6.dp))
}

@Composable
private fun PlainWords(card: StackCard) {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth().background(p.bubble, RoundedCornerShape(10.dp)).padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(if (card.explain == null) tr("The agent wrote no plain words for this card.") else tr("In plain words"), style = MaterialTheme.typography.labelMedium, color = p.inkMuted)
        card.explain?.let { Markdown(it, card = true) }
        card.risks?.takeIf { it.isNotEmpty() }?.let { r ->
            Text(tr("Risks"), style = MaterialTheme.typography.labelMedium, color = p.inkMuted, modifier = Modifier.padding(top = 4.dp))
            r.forEach { Text("• $it", color = p.ink, style = MaterialTheme.typography.bodyMedium) }
        }
    }
}

/** Every card with its state and answer: the dock's overview and, folded in the chat, the stack's row. */
@Composable
fun StackOverview(cards: List<StackCard>, onGo: ((String) -> Unit)? = null) {
    val p = LocalPalette.current
    Column {
        cards.forEach { c ->
            val go = onGo != null && c.state != "withdrawn"
            Row(
                Modifier.fillMaxWidth().then(if (go) Modifier.clickable { onGo?.invoke(c.id) } else Modifier).padding(vertical = 7.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                StackStateTag(c.state)
                Column(Modifier.weight(1f)) {
                    Text(c.question, color = p.ink, style = MaterialTheme.typography.bodyMedium)
                    c.note?.let { Text(it, color = p.inkMuted, style = MaterialTheme.typography.bodySmall) }
                }
                c.decision?.let { Text(it.label, color = p.inkMuted, style = MaterialTheme.typography.labelMedium) }
            }
            Box(Modifier.fillMaxWidth().background(p.line).heightIn(min = 0.5.dp, max = 0.5.dp))
        }
    }
}

/** Where the stack was put up in the chat: one line with the counts; a tap shows every card. */
@Composable
fun StackRow(e: ChatEvent) {
    val p = LocalPalette.current
    var open by rememberSaveable(e.id) { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().background(p.surface, RoundedCornerShape(12.dp)).border(0.5.dp, p.line, RoundedCornerShape(12.dp)).padding(horizontal = 12.dp, vertical = 9.dp)) {
        Row(Modifier.fillMaxWidth().clickable { open = !open }, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(tr("Decisions") + " · " + e.title.orEmpty(), fontWeight = FontWeight.SemiBold, color = p.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            Text(Stacks.shownLine(e.cards.orEmpty()) + (e.closed?.takeIf { it.isNotEmpty() }?.let { " · $it" } ?: ""), style = MaterialTheme.typography.bodySmall, color = p.inkFaint, maxLines = 1)
        }
        if (open) StackOverview(e.cards.orEmpty())
    }
}
