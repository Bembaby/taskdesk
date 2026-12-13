package dev.taskdesk.mobile

/**
 * Android's Settings as a plain list: the profile entry, the root's groups and sections in their order, and for the
 * pages Profile, Tasks and replies, Dictation, Maintenance and Updates and system their group titles and row labels in order. web/settings.cases.json
 * is the spec (the same Settings on web, iPhone and Android; web/settingstree.ts and ios/Taskdesk/SettingsTree.swift keep
 * their own list); SettingsTreeTest checks this one against the spec's "android" entries. The screens read their headers
 * and labels from here (ui/SettingsScreen.kt walks `groups` and `sectionsIn`, the pages take `Profile.NAME`, …), so a
 * change in the spec fails the test until the app follows. Labels are English tr() keys, translated where they show.
 * Runtime conditions (the demo, a single computer, a paired computer) may hide an entry, never move or rename it.
 */
object SettingsTree {
    data class Section(val id: String, val label: String, val group: String) {
        /** The tr() key of the label: the label itself, or with a context where its plain English key means something
         *  else elsewhere ("Dictation" the section, as the web's `labelKey` in web/settingstree.ts). */
        val key: String get() = if (id == "voice") "Dictation##settings section" else label
    }
    data class Group(val title: String, val rows: List<String>)

    /** The profile card at the top of Settings: the page's title and the line below the name. */
    val profile = Section("profile", "Profile", "")
    const val PROFILE_SUB = "Profile and notifications"

    val groups = listOf("Preferences", "AI", "Access", "Devices", "Taskdesk")

    val sections = listOf(
        Section("behavior", "Tasks and replies", "Preferences"),
        Section("voice", "Dictation", "Preferences"),
        Section("accounts", "AI models", "AI"),
        Section("connectors", "Connectors", "Access"),
        Section("passwords", "Passwords and keys", "Access"),
        Section("mac", "Your computer", "Devices"),
        Section("places", "Environments", "Devices"),
        Section("general", "Updates and system", "Taskdesk"),
        Section("usage", "Usage and costs", "Taskdesk"),
        Section("care", "Maintenance", "Taskdesk"),
    )

    fun section(id: String): Section = sections.first { it.id == id }
    fun sectionsIn(group: String): List<Section> = sections.filter { it.group == group }

    /** Settings › Profile (ProfilePage). */
    object Profile {
        const val NAME = "Your name"
        const val SIGNED_IN_AS = "Signed in as"
        const val LANGUAGE = "Language"
        const val NAMES_IN_APP_LANGUAGE = "Task names in the app's language"
        const val NOTIFICATIONS = "Notifications"
        const val REACHES = "What reaches this device"
        val groups = listOf(
            Group("", listOf(NAME, SIGNED_IN_AS, LANGUAGE, NAMES_IN_APP_LANGUAGE)),
            Group(NOTIFICATIONS, listOf(NOTIFICATIONS)),
            Group(REACHES, emptyList()),
        )
    }

    /** Settings › Tasks and replies (BehaviorPage). */
    object Behavior {
        const val TASK_LIST = "Task list"
        const val NEXT_TASK = "Open the next task after a decision"
        const val WORKING_SEPARATELY = "Working tasks in their own tab"
        const val INPUT = "Input"
        const val VOICE_INPUT = "Voice input"
        const val OPEN_LINKS = "Open links in"
        const val THIS_DEVICE = "This device"
        const val FULL_WIDTH = "Chat full width on a wide screen"
        const val HAPTICS = "Haptics"
        const val QUICK_LINK = "Quick link"
        val groups = listOf(
            Group(TASK_LIST, listOf(NEXT_TASK, WORKING_SEPARATELY)),
            Group(INPUT, listOf(VOICE_INPUT, OPEN_LINKS)),
            Group(THIS_DEVICE, listOf(FULL_WIDTH, HAPTICS, QUICK_LINK)),
        )
    }

    /** Settings › Dictation (VoicePage). */
    object Voice {
        const val TRANSCRIBE_WITH = "Speech service"
        const val LIVE_TEXT = "Live text"
        val groups = listOf(Group("", listOf(TRANSCRIBE_WITH, LIVE_TEXT)))
    }

    /** Settings › Maintenance (CarePage). */
    object Care {
        const val HEALTHY = "Automatic repairs"
        const val UPDATES = "Updates"
        const val NIGHTLY = "Nightly check-up"
        const val LAST_NIGHTLY = "Last check-up"
        const val BUG_REPORTS = "Bug reports"
        const val REPORT = "Report a bug or share an idea"
        const val SHOW_REPORTS = "Show all reported bugs"
        const val FAILURES = "Failures, last 7 days"
        const val SHOW_FAILURES = "Show all failures"
        const val ADVANCED = "Advanced"
        const val REPAIR = "Repair failures at once"
        const val REPORT_PROBLEMS = "Send problems to the Taskdesk team"
        const val GITHUB = "GitHub"
        const val OFFER_REPORT = "Offer a report when Taskdesk hits an error"
        val groups = listOf(
            Group(HEALTHY, listOf(UPDATES, NIGHTLY, LAST_NIGHTLY)),
            Group(BUG_REPORTS, listOf(REPORT, SHOW_REPORTS)),
            Group(FAILURES, listOf(SHOW_FAILURES)),
            Group(ADVANCED, listOf(REPAIR, REPORT_PROBLEMS, GITHUB, OFFER_REPORT)),
        )
    }

    /** Settings › Updates and system (ServerPage). */
    object General {
        const val UPDATES = "Updates"
        const val SERVER = "Server"
        const val ADDRESS = "Address"
        const val YOUR_SERVERS = "Your servers"
        const val UPDATE_SETTINGS = "Update settings"
        const val HELP = "Help"
        const val PRIVACY = "Privacy policy"
        val groups = listOf(
            Group("", listOf(UPDATES)),
            Group(SERVER, listOf(ADDRESS, YOUR_SERVERS)),
            Group(UPDATE_SETTINGS, emptyList()),
            Group(HELP, listOf(PRIVACY)),
        )
    }

    /** The pages with a spec, by the spec's page id. */
    val pages: Map<String, List<Group>> = mapOf(
        "profile" to Profile.groups,
        "behavior" to Behavior.groups,
        "voice" to Voice.groups,
        "care" to Care.groups,
        "general" to General.groups,
    )

    /** Every English key of the tree (the test checks each has German). */
    val keys: Set<String> get() = buildSet {
        add(profile.label); add(PROFILE_SUB); addAll(groups); sections.forEach { add(it.key) }
        pages.values.flatten().forEach { g -> if (g.title.isNotEmpty()) add(g.title); addAll(g.rows) }
    }
}
