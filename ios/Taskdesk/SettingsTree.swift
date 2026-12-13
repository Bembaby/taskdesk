import Foundation

/// The iPhone's Settings tree: the profile entry at the top, the sections in their groups and order, and the groups and
/// rows of the pages that have a spec (profile, behavior, voice, care, general). web/settings.cases.json is the source
/// (the same Settings on web, iPhone and Android); SettingsTreeTests checks this list against its "ios" entries. The
/// views read their labels and order from here (`SettingsView` walks `groups` and `sections(in:)`, the pages take their
/// group titles and row labels from the page enums), so a change in the spec fails the test until the app follows.
/// Labels are English tr() keys; the views translate them where they show (`tr(SettingsTree.Behavior.haptics)`, a section by its `key`).
/// Runtime conditions (a shared server, the demo, a paired computer) may hide an entry, never move or rename it.
enum SettingsTree {
    struct Entry: Equatable {
        let id: String
        let label: String
        let group: String
        /// The row's SF Symbol in the Settings list.
        let icon: String
        /// The tr() key of the label: the label itself, or with a context where its plain English key means something
        /// else elsewhere ("Dictation" the section, as the web's `labelKey` in web/settingstree.ts).
        var key: String { id == "voice" ? "Dictation##settings section" : label } // i18n-ignore
    }

    struct Group: Equatable {
        let title: String
        let rows: [String]
    }

    static let groups = ["Preferences", "AI", "Access", "Devices", "Taskdesk"] // i18n-ignore

    static let profileId = "profile"
    static let profileLabel = "Profile" // i18n-ignore
    static let profileSub = "Profile and notifications" // i18n-ignore

    static let sections: [Entry] = [
        Entry(id: "behavior", label: "Tasks and replies", group: "Preferences", icon: "slider.horizontal.3"), // i18n-ignore
        Entry(id: "voice", label: "Dictation", group: "Preferences", icon: "mic"), // i18n-ignore
        Entry(id: "accounts", label: "AI models", group: "AI", icon: "cpu"), // i18n-ignore
        Entry(id: "connectors", label: "Connectors", group: "Access", icon: "point.3.connected.trianglepath.dotted"), // i18n-ignore
        Entry(id: "passwords", label: "Passwords and keys", group: "Access", icon: "lock.shield"), // i18n-ignore
        Entry(id: "mac", label: "Your computer", group: "Devices", icon: "laptopcomputer"), // i18n-ignore
        Entry(id: "places", label: "Environments", group: "Devices", icon: "desktopcomputer.and.iphone"), // i18n-ignore
        Entry(id: "general", label: "Updates and system", group: "Taskdesk", icon: "gearshape"), // i18n-ignore
        Entry(id: "usage", label: "Usage and costs", group: "Taskdesk", icon: "gauge.with.dots.needle.50percent"), // i18n-ignore
        Entry(id: "care", label: "Maintenance", group: "Taskdesk", icon: "stethoscope"), // i18n-ignore
    ]

    /// The sections of one group, in their order.
    static func sections(in group: String) -> [Entry] { sections.filter { $0.group == group } }

    /// A section by its id (the label a page uses as its title).
    static func entry(_ id: String) -> Entry { sections.first { $0.id == id }! }

    /// Settings › Profile (`ProfileView`).
    enum Profile {
        static let name = "Your name" // i18n-ignore
        static let signedInAs = "Signed in as" // i18n-ignore
        static let language = "Language" // i18n-ignore
        static let namesInAppLanguage = "Task names in the app's language" // i18n-ignore
        static let notifications = "Notifications" // i18n-ignore
        static let reaches = "What reaches this device" // i18n-ignore
        static let groups = [
            Group(title: "", rows: [name, signedInAs, language, namesInAppLanguage]),
            Group(title: notifications, rows: [notifications]),
            Group(title: reaches, rows: []),
        ]
    }

    /// Settings › Tasks and replies (`BehaviorView`).
    enum Behavior {
        static let taskList = "Task list" // i18n-ignore
        static let nextTask = "Open the next task after a decision" // i18n-ignore
        static let workingSeparately = "Working tasks in their own tab" // i18n-ignore
        static let input = "Input" // i18n-ignore
        static let voiceInput = "Voice input" // i18n-ignore
        static let openLinks = "Open links in" // i18n-ignore
        static let thisDevice = "This device" // i18n-ignore
        static let fullWidth = "Chat full width on a wide screen" // i18n-ignore
        static let haptics = "Haptics" // i18n-ignore
        static let quickLink = "Quick link" // i18n-ignore
        static let groups = [
            Group(title: taskList, rows: [nextTask, workingSeparately]),
            Group(title: input, rows: [voiceInput, openLinks]),
            Group(title: thisDevice, rows: [fullWidth, haptics, quickLink]),
        ]
    }

    /// Settings › Dictation (`VoiceView`).
    enum Voice {
        static let transcribeWith = "Speech service" // i18n-ignore
        static let liveText = "Live text" // i18n-ignore
        static let groups = [Group(title: "", rows: [transcribeWith, liveText])]
    }

    /// Settings › Maintenance (`CareView`).
    enum Care {
        static let healthy = "Automatic repairs" // i18n-ignore
        static let updates = "Updates" // i18n-ignore
        static let nightly = "Nightly check-up" // i18n-ignore
        static let lastNightly = "Last check-up" // i18n-ignore
        static let bugReports = "Bug reports" // i18n-ignore
        static let report = "Report a bug or share an idea" // i18n-ignore
        static let showReports = "Show all reported bugs" // i18n-ignore
        static let failures = "Failures, last 7 days" // i18n-ignore
        static let showFailures = "Show all failures" // i18n-ignore
        static let advanced = "Advanced" // i18n-ignore
        static let repair = "Repair failures at once" // i18n-ignore
        static let reportProblems = "Send problems to the Taskdesk team" // i18n-ignore
        static let github = "GitHub" // i18n-ignore
        static let offerReport = "Offer a report when Taskdesk hits an error" // i18n-ignore
        static let groups = [
            Group(title: healthy, rows: [updates, nightly, lastNightly]),
            Group(title: bugReports, rows: [report, showReports]),
            Group(title: failures, rows: [showFailures]),
            Group(title: advanced, rows: [repair, reportProblems, github, offerReport]),
        ]
    }

    /// Settings › Updates and system (`ServerView`).
    enum General {
        static let updates = "Updates" // i18n-ignore
        static let server = "Server" // i18n-ignore
        static let address = "Address" // i18n-ignore
        static let yourServers = "Your servers" // i18n-ignore
        static let updateSettings = "Update settings" // i18n-ignore
        static let help = "Help" // i18n-ignore
        static let privacy = "Privacy policy" // i18n-ignore
        static let groups = [
            Group(title: "", rows: [updates]),
            Group(title: server, rows: [address, yourServers]),
            Group(title: updateSettings, rows: []),
            Group(title: help, rows: [privacy]),
        ]
    }

    /// The pages with a spec, by the spec's page id.
    static let pages: [String: [Group]] = [
        "profile": Profile.groups,
        "behavior": Behavior.groups,
        "voice": Voice.groups,
        "care": Care.groups,
        "general": General.groups,
    ]
}
