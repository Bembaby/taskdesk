---
paths:
  - "ios/Taskdesk/NewTaskView.swift"
  - "ios/Taskdesk/InAppBrowser.swift"
---

iPhone settings follow the shared spec (`web/settings.cases.json`, see `settings-parity`): the same groups, sections and labels as the web. Every switch of how Taskdesk acts lives on one page, Settings › Tasks and replies (`BehaviorView` in `NewTaskView.swift`), in the spec's blocks: Task list (Open the next task after a decision, Working tasks in their own tab), Input (Voice input, Open links in) and This device (Chat full width on a wide screen, Haptics, Quick link); a new switch of that kind goes into its block there and into the spec, not into the Settings list. Links (`ios/Taskdesk/InAppBrowser.swift`): one `openURL` action at the root (`TaskdeskApp`) opens every web link of cards and messages in the default browser (Safari, Chrome, …; default) or, with Open links › In the app (this device, `LinkOpening.key`), in Safari's in-app view (SFSafariViewController, X to close); a link chip's long press opens it the other way once.
