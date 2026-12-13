package dev.taskdesk.mobile.ui

import dev.taskdesk.mobile.tr
import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import dev.taskdesk.mobile.BugReports
import dev.taskdesk.mobile.I18n
import dev.taskdesk.mobile.Lang
import dev.taskdesk.mobile.LinkOpening
import dev.taskdesk.mobile.RemindTimes
import dev.taskdesk.mobile.SettingsRules
import dev.taskdesk.mobile.SettingsTree
import dev.taskdesk.mobile.TaskdeskApp
import dev.taskdesk.mobile.api.AccountUsage
import dev.taskdesk.mobile.api.BugReportRow
import dev.taskdesk.mobile.api.BugReportsPage
import dev.taskdesk.mobile.api.Me
import dev.taskdesk.mobile.api.ProviderUsage
import dev.taskdesk.mobile.push.Push
import kotlinx.coroutines.launch

/** Whether Android shows this app's notifications, read again each time the app comes back (from system settings). */
@Composable
internal fun rememberSystemNotifications(): Boolean {
    val ctx = LocalContext.current
    var on by remember { mutableStateOf(Push.osAllowed(ctx)) }
    val owner = LocalLifecycleOwner.current
    DisposableEffect(owner) {
        val o = LifecycleEventObserver { _, e -> if (e == Lifecycle.Event.ON_RESUME) on = Push.osAllowed(ctx) }
        owner.lifecycle.addObserver(o)
        onDispose { owner.lifecycle.removeObserver(o) }
    }
    return on
}

/** Settings › Profile, like the web's and the iPhone's ProfileView: your name, who is signed in, the app's language, task
 *  names, then this phone's notifications and the kinds that reach it. */
@Composable
internal fun ProfilePage(me: Me?, offline: Boolean, demo: Boolean, actions: SettingsActions, onBack: () -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val focus = androidx.compose.ui.platform.LocalFocusManager.current
    var name by remember(me?.name) { mutableStateOf(me?.name.orEmpty()) }
    var note by remember { mutableStateOf<dev.taskdesk.mobile.vault.Note?>(null) }
    fun save() {
        val n = name.trim()
        val saveName = actions.saveName ?: return
        if (n.isEmpty() || n == me?.name) return
        scope.launch {
            runCatching { saveName(n) }
                .onSuccess { note = dev.taskdesk.mobile.vault.Note(true, tr("Agents call you {name} from their next turn.", "name" to it)) }
                .onFailure { note = dev.taskdesk.mobile.vault.Note(false, it.message ?: tr("Did not work")) }
        }
    }
    SettingsPage(tr(SettingsTree.profile.label), onBack) { pad ->
        LazyColumn(Modifier.padding(pad).fillMaxSize()) {
            note?.let { n -> item { NoteRow(n) } }
            item { Spacer8() }
            item {
                OutlinedTextField(
                    value = name, onValueChange = { name = it },
                    label = { Text(tr(SettingsTree.Profile.NAME)) },
                    singleLine = true, enabled = me != null && !offline && actions.saveName != null,
                    keyboardOptions = KeyboardOptions(imeAction = androidx.compose.ui.text.input.ImeAction.Done),
                    keyboardActions = androidx.compose.foundation.text.KeyboardActions(onDone = { focus.clearFocus() }),
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp)
                        .onFocusChanged { if (!it.isFocused) save() },
                )
            }
            if (me?.multiplayer == true && me.name != null) item {
                InfoRow(tr(SettingsTree.Profile.SIGNED_IN_AS), if (me.admin == true) "${me.name} · ${tr("admin")}" else me.name)
            }
            // The app's language, the person's own setting (the web's): here at once, then on the server.
            item { Text(tr(SettingsTree.Profile.LANGUAGE), color = LocalPalette.current.ink, modifier = Modifier.padding(start = 16.dp, top = 12.dp)) }
            item { RadioRow("English", I18n.lang == Lang.EN) { setLanguage(ctx, "en") } } // i18n-ignore: language names stay as written
            item { RadioRow("Deutsch", I18n.lang == Lang.DE) { setLanguage(ctx, "de") } } // i18n-ignore: language names stay as written
            // An older server does not say it and has no phone route for it: no switch.
            me?.namesInAppLanguage?.let { on ->
                item { SwitchRow(tr(SettingsTree.Profile.NAMES_IN_APP_LANGUAGE), null, on, !offline, actions.namesInAppLanguage) }
            }
            item { SetFoot(tr("Your name is what agents call you. Language and task names: on all your devices.")) }
            item { NotificationsSection(demo) }
            item { Spacer8() }
        }
    }
}

/** Settings › Tasks and replies, like the iPhone's BehaviorView: every switch of how Taskdesk acts, on one page. */
@Composable
internal fun BehaviorPage(me: Me?, autoNext: Boolean, offline: Boolean, actions: SettingsActions, onBack: () -> Unit) {
    val ctx = LocalContext.current
    val inApp by LinkOpening.inApp.collectAsState()
    val quick by LinkOpening.quickLink.collectAsState()
    val haptics by dev.taskdesk.mobile.Haptics.on.collectAsState()
    val full by dev.taskdesk.mobile.Wide.fullWidth(ctx).collectAsState()
    val b = SettingsTree.Behavior
    SettingsPage(tr(SettingsTree.section("behavior").key), onBack) { pad ->
        LazyColumn(Modifier.padding(pad).fillMaxSize()) {
            item { Head(tr(b.TASK_LIST)) }
            item { SwitchRow(tr(b.NEXT_TASK), tr("Off: the chat stays open and its note has a Next button. This device only."), autoNext, true, actions.autoNext) }
            if (me != null) item { SwitchRow(tr(b.WORKING_SEPARATELY), tr("On: the chips Needs you and Working. Off: one chip, Active. On all your devices."), me.workingChip, !offline, actions.workingChip) }

            item { Head(tr(b.INPUT)) }
            if (me != null) item { SwitchRow(tr(b.VOICE_INPUT), tr("The mic in the reply box and in New task. Off when you dictate with another tool. On all your devices."), me.voice != false, !offline, actions.voice) }
            item { Text(tr(b.OPEN_LINKS), color = LocalPalette.current.ink, modifier = Modifier.padding(start = 16.dp, top = 12.dp)) }
            item { RadioRow(tr("In your browser"), !inApp) { LinkOpening.setInApp(ctx, false) } }
            item { RadioRow(tr("In the app"), inApp) { LinkOpening.setInApp(ctx, true) } }
            item { SetFoot(tr("Links on cards and in messages. Hold a link on a card to open it the other way once. This device only.")) }

            item { Head(tr(b.THIS_DEVICE)) }
            // Wide screen (WideFrame.kt): kept by Wide.kt like the iPhone's chatFullscreen.
            item { SwitchRow(tr(b.FULL_WIDTH), tr("A tablet, an opened foldable or the phone turned: the chat over the full width, the list hidden."), full, true) { dev.taskdesk.mobile.Wide.setFullWidth(ctx, it) } }
            item { SwitchRow(tr(b.HAPTICS), tr("A light tick when you send, and on a long press."), haptics, true) { dev.taskdesk.mobile.Haptics.set(ctx, it) } }
            item { Text(tr(b.QUICK_LINK), color = LocalPalette.current.ink, modifier = Modifier.padding(start = 16.dp, top = 12.dp, bottom = 6.dp)) }
            item {
                var text by remember { mutableStateOf(quick) }
                OutlinedTextField(
                    value = text, onValueChange = { text = it; LinkOpening.setQuickLink(ctx, it) },
                    placeholder = { Text("https://…") }, singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, autoCorrectEnabled = false),
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                )
            }
            item { SetFoot(tr("Quick link: a page one tap away in the task list (the building icon), e.g. your intranet. Empty: no button.") + " " + tr("This device only.")) }
            item { Spacer8() }
        }
    }
}

/** Settings › Dictation: who makes the final text of a dictation, and the phone's live preview while you speak. */
@Composable
internal fun VoicePage(me: Me?, isServer: Boolean, onBack: () -> Unit) {
    val ctx = LocalContext.current
    val liveLang by dev.taskdesk.mobile.LiveText.language.collectAsState()
    val v = SettingsTree.Voice
    SettingsPage(tr(SettingsTree.section("voice").key), onBack) { pad ->
        LazyColumn(Modifier.padding(pad).fillMaxSize()) {
            item { Spacer8() }
            if (me?.voice == false) item { Plain(tr("Voice input is off: Settings › Tasks and replies.")) }
            // Android has one engine: Taskdesk makes the final text (on the server or your computer).
            item { InfoRow(tr(v.TRANSCRIBE_WITH), if (isServer) tr("Taskdesk (server)") else tr("Taskdesk (your computer)")) }
            item { LanguageRow(liveLang) { dev.taskdesk.mobile.LiveText.set(ctx, it) } }
            item { SetFoot(tr("Live text: while you speak, this phone shows a quick preview; the final text from Taskdesk replaces it. This device only.")) }
        }
    }
}

@Composable
private fun RadioRow(title: String, selected: Boolean, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        RadioButton(selected = selected, onClick = onClick)
        Text(title, color = LocalPalette.current.ink)
    }
}

/** Settings › AI models, like the iPhone's: every AI provider as an equal, Claude accounts and the others by vendor. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun AiModelsPage(me: Me?, accounts: List<AccountUsage>, providers: List<ProviderUsage>, offline: Boolean, refreshing: Boolean, actions: SettingsActions, onBack: () -> Unit) {
    val p = LocalPalette.current
    LaunchedEffect(Unit) { actions.loadUsage() }
    val shown = SettingsRules.shownAccounts(accounts)
    val sections = SettingsRules.usageSections(shown, providers)
    SettingsPage(tr(SettingsTree.section("accounts").key), onBack, actions = {
        actions.addAccount?.let { a -> IconButton(onClick = a) { Icon(Icons.Filled.Add, tr("Add account")) } }
    }) { pad ->
        PullToRefreshBox(isRefreshing = refreshing, onRefresh = { if (!offline) actions.refreshUsage() }, modifier = Modifier.padding(pad).fillMaxSize()) {
            LazyColumn(Modifier.fillMaxSize().padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                item { Box(Modifier.height(4.dp)) }
                if (accounts.isEmpty() && providers.isEmpty()) {
                    item { Box(Modifier.fillMaxWidth().padding(top = 40.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = p.inkFaint) } }
                } else {
                    if (sections.isEmpty()) item {
                        Text(tr(SettingsRules.NO_PROVIDER), color = p.inkFaint, modifier = Modifier.padding(top = 24.dp))
                    }
                    // Claude is a section like the others: shown only with accounts, in the same order (ready first, then by name).
                    sections.forEach { section ->
                        item(key = "s-" + section.key) { SectionHeading(section.label) }
                        when (section) {
                            is SettingsRules.UsageSection.Claude -> {
                                items(section.accounts, key = { "a-" + (it.id ?: it.email) }) { a -> AccountCard(a) }
                                actions.switchAccount?.takeIf { section.accounts.size > 1 }?.let { a ->
                                    item(key = "switch") {
                                        UsageCardBox(Modifier.clickable(onClick = a)) {
                                            Row(verticalAlignment = Alignment.CenterVertically) {
                                                Column(Modifier.weight(1f)) {
                                                    Text(tr("Switch account"), fontWeight = FontWeight.SemiBold, color = p.ink)
                                                    Text(tr("Put another account first for new tasks; tasks that wait on a usage limit go on with it"), style = MaterialTheme.typography.bodySmall, color = p.inkFaint)
                                                }
                                                Icon(androidx.compose.material.icons.Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = p.inkFaint)
                                            }
                                        }
                                    }
                                }
                                item(key = "order-note") {
                                    Text(tr("Your tasks use the first account in your order that has room. Pull down to check every account now."),
                                        style = MaterialTheme.typography.bodySmall, color = p.inkFaint, modifier = Modifier.padding(horizontal = 4.dp))
                                }
                            }
                            is SettingsRules.UsageSection.Vendor ->
                                items(section.vendor.providers, key = { "p-" + it.id }) { pr -> ProviderCard(pr) }
                        }
                    }
                    actions.addAccount?.let { a ->
                        item(key = "add") {
                            UsageCardBox(Modifier.clickable(onClick = a)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Filled.Add, null, tint = p.inkMuted, modifier = Modifier.padding(end = 10.dp))
                                    Text(tr("Add an account or key"), fontWeight = FontWeight.SemiBold, color = p.ink)
                                }
                            }
                        }
                    }
                }
                item { Box(Modifier.height(16.dp)) }
            }
        }
    }
}

@Composable
private fun SectionHeading(title: String) {
    Text(title, style = MaterialTheme.typography.labelLarge, color = LocalPalette.current.inkMuted, modifier = Modifier.padding(start = 4.dp, top = 6.dp))
}

@Composable
private fun UsageCardBox(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val p = LocalPalette.current
    Column(
        Modifier.fillMaxWidth().background(p.surface, RoundedCornerShape(14.dp)).then(modifier).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) { content() }
}

@Composable
private fun Badge(text: String, bad: Boolean, strong: Boolean = false) {
    val p = LocalPalette.current
    Text(
        text, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold,
        color = if (bad) p.danger else if (strong) p.onInk else p.inkMuted,
        modifier = Modifier.background(if (bad) p.danger.copy(alpha = 0.12f) else if (strong) p.ink else p.surfaceStrong, RoundedCornerShape(50)).padding(horizontal = 8.dp, vertical = 3.dp),
    )
}

/**
 * One Claude account: state, problem, bars, the tasks running on it and when it was checked. `onUse`/`onRelogin`: the
 * account switch of a task's limit row puts its buttons here (none on the Usage page).
 */
@Composable
internal fun AccountCard(a: AccountUsage, onUse: (() -> Unit)? = null, onRelogin: (() -> Unit)? = null, below: @Composable () -> Unit = {}) {
    val p = LocalPalette.current
    val state = SettingsRules.accountState(a)
    UsageCardBox {
        Row(verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f).padding(end = 8.dp)) {
                Text(a.title, fontWeight = FontWeight.SemiBold, color = p.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                a.plan?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = p.inkFaint) }
            }
            val (text, bad) = SettingsRules.accountBadge(a)
            Badge(text, bad, strong = !bad && a.active == true)
        }
        SettingsRules.accountProblem(a)?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = p.danger) }
        if (state == "limited") a.limitedUntil?.let { Text(tr("Usable again {when}", "when" to RemindTimes.text(it.toLong())), style = MaterialTheme.typography.bodySmall, color = p.inkMuted) }
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (a.usage?.noFiveHour == true) {
                Bar(tr("Week"), a.usage.sevenDay?.pct, a.usage.sevenDay?.resetsAt)
                Text(tr("Claude reports no 5-hour limit"), style = MaterialTheme.typography.bodySmall, color = p.inkFaint)
            } else {
                Bar(tr("5 hours"), a.usage?.fiveHour?.pct, a.usage?.fiveHour?.resetsAt)
                Bar(tr("Week"), a.usage?.sevenDay?.pct, a.usage?.sevenDay?.resetsAt)
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            val n = a.tasks?.size ?: 0
            if (n > 0) Dot(DotTone.ok, PartSize.sm, modifier = Modifier.padding(end = 6.dp))
            Text(SettingsRules.tasksRunning(n), style = MaterialTheme.typography.bodySmall, color = if (n > 0) p.inkMuted else p.inkFaint, modifier = Modifier.weight(1f))
            Text(SettingsRules.checkedAgo(a.checkedAt ?: a.usage?.at), style = MaterialTheme.typography.bodySmall, color = p.inkFaint)
        }
        below()
    }
}

@Composable
private fun ProviderCard(pr: ProviderUsage) {
    val p = LocalPalette.current
    val groups = if (pr.ready) SettingsRules.groups(pr) else emptyList()
    val limit = if (pr.ready) SettingsRules.limit(pr) else null
    UsageCardBox {
        Row(verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f).padding(end = 8.dp)) {
                Text(pr.name.ifBlank { pr.id }, fontWeight = FontWeight.SemiBold, color = p.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (pr.status.isNotBlank()) Text(pr.status, style = MaterialTheme.typography.bodySmall, color = if (pr.ready) p.inkFaint else p.danger)
            }
            Badge(if (!pr.ready) tr("Not ready") else if (limit != null) tr("Limited") else tr("Ready"), bad = !pr.ready || limit != null)
        }
        limit?.resetsAt?.let { Text(tr("Usable again {when}", "when" to RemindTimes.text(it.toLong())), style = MaterialTheme.typography.bodySmall, color = p.inkMuted) }
        if (groups.size == 1) groups[0].windows.forEach { w -> Bar(w.label, w.pct, w.resetsAt) }
        else groups.forEachIndexed { i, g ->
            if (i > 0) androidx.compose.material3.HorizontalDivider(color = p.line)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(g.name, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = p.ink, modifier = Modifier.weight(1f))
                if (g.limited) Badge(tr("Limited"), true)
            }
            if (g.limited) g.limitedUntil?.let { Text(tr("Usable again {when}", "when" to RemindTimes.text(it.toLong())), style = MaterialTheme.typography.bodySmall, color = p.inkMuted) }
            g.windows.forEach { w -> Bar(w.label, w.pct, w.resetsAt) }
        }
    }
}

@Composable
private fun Bar(label: String, pct: Double?, resetsAt: Double?) {
    val p = LocalPalette.current
    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(label, style = MaterialTheme.typography.labelMedium, color = p.inkMuted, modifier = Modifier.weight(1f))
            if (pct != null) {
                resetsAt?.takeIf { it > System.currentTimeMillis() }?.let {
                    Text(tr("resets {when}", "when" to RemindTimes.text(it.toLong())), style = MaterialTheme.typography.labelSmall, color = p.inkFaint, modifier = Modifier.padding(end = 8.dp))
                }
                Text("${Math.round(pct)}%", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = if (pct >= 90) p.danger else p.ink)
            } else Text(tr("not checked yet"), style = MaterialTheme.typography.labelSmall, color = p.inkFaint)
        }
        Progress(pct, if ((pct ?: 0.0) >= 90) ProgressTone.bad else ProgressTone.neutral)
    }
}

/** Settings › Maintenance › Bug reports › Show all reported bugs (the iPhone's BugReportsList). */
@Composable
internal fun BugReportsListPage(reports: List<BugReportRow>, openTask: (String) -> Unit, onBack: () -> Unit) {
    SettingsPage(tr("Bug reports"), onBack) { pad ->
        LazyColumn(Modifier.padding(pad).fillMaxSize()) {
            items(reports.sortedByDescending { it.at }, key = { "r-" + it.id }) { r ->
                ReportRow(r, r.githubTask?.takeIf { r.status == "github" }?.let { t -> { openTask(t) } })
            }
        }
    }
}

/** One sent report: its words (or the error), kind, when, and its state. */
@Composable
private fun ReportRow(r: BugReportRow, onOpen: (() -> Unit)?) {
    val p = LocalPalette.current
    Row(Modifier.fillMaxWidth().then(if (onOpen != null) Modifier.clickable(onClick = onOpen) else Modifier).padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(r.text.ifBlank { r.summary.orEmpty() }.ifBlank { if (r.kind == "idea") tr("Idea") else tr("Bug") }, color = p.ink, maxLines = 2)
            Row {
                Text((if (r.kind == "idea") tr("Idea") else tr("Bug")) + " · " + RemindTimes.text(r.at.toLong()) + " · ", style = MaterialTheme.typography.labelSmall, color = p.inkFaint)
                Text(tr(BugReports.statusLabel(r.status)), style = MaterialTheme.typography.labelSmall,
                    color = if (r.status == "refused") p.danger else if (r.status == "sent" || r.status == "github") p.live else p.inkFaint)
            }
        }
        if (onOpen != null) Icon(androidx.compose.material.icons.Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = p.inkFaint)
    }
    Divider()
}

/** Settings › Tasks and replies › This device › Quick link: its button in the task list's bar, the page in a Custom Tab (it keeps its sign-ins). */
@Composable
internal fun QuickLinkButton() {
    val ctx = LocalContext.current
    val quick by LinkOpening.quickLink.collectAsState()
    val url = SettingsRules.quickLink(quick) ?: return
    IconButton(onClick = { LinkOpening.open(ctx, url, inApp = true) }) { Icon(Glyphs.Building, SettingsRules.hostOf(url)) }
}


/** Settings › Profile › Language: Store.setLanguage of this activity (the same Store MainActivity holds). */
private fun setLanguage(ctx: android.content.Context, code: String) {
    var c: android.content.Context? = ctx
    while (c is android.content.ContextWrapper) {
        if (c is androidx.activity.ComponentActivity) {
            androidx.lifecycle.ViewModelProvider(c)[dev.taskdesk.mobile.Store::class.java].setLanguage(ctx, code)
            return
        }
        c = c.baseContext
    }
    I18n.set(ctx, code)
}

