---
paths:
  - "server/mobile.ts"
  - "ios/**"
  - "ios/project.yml"
  - "ios/Taskdesk/KeychainNames.swift"
  - "web/PairPhone.tsx"
  - "server/routes/mobile.ts"
  - "server/push.ts"
  - "scripts/push-key.sh"
  - "push-relay/**"
  - "server/pushrelay.ts"
  - "ios/Taskdesk/PushSeal.swift"
  - "ios/TaskdeskNotify/**"
  - "push-relay/relay.test.mjs"
  - "server/pushrelay.test.ts"
  - "server/pushseal.cases.json"
  - "server/pushseal.fcm.cases.json"
  - "server/pushsid.cases.json"
---

`server/mobile.ts`: the iPhone app's listener (Tailscale address only, bearer token, an allowlist of API calls). The reads the phone polls answer with an ETag and 304 (`jsonCached`): the list, a chat's events, `GET /api/vault`, and through the API router the to-dos, issues and Bots (iPhone side: note `mobile-smooth`). `ios/`: the SwiftUI app (XcodeGen `project.yml`); `pnpm mobile:install` builds, installs and pairs it (with the person's own Apple ID, push optional: `TASKDESK_PUSH`, docs/iphone.md is the guide; a build without the push entitlement says so in Settings › Notifications, `Push.buildHasNoPush`). The app's own Keychain items are named in `ios/Taskdesk/KeychainNames.swift` (`dev.taskdesk.*`; older names are renamed once at start, `migrate`). Pairing from the web UI (no Mac, no SSH): `⇧I` (`web/PairPhone.tsx`) shows a QR code of the person's own link from `GET /api/mobile/pair` (`routes/mobile.ts`, `pairLink`; web UI identity only, not on the iPhone listener; on a server of the Taskdesk network `pairReply` answers `{mesh: true}` instead of the 503 when Tailscale does not run there, and ⇧I shows the phone join code of `POST /api/mesh/join` (the person's click; tests `server/mobilepair.test.ts`), with "Use Tailscale instead" when the server runs both). `server/push.ts`: push notifications to the app (APNs) when a task lands in Needs you (the phone's own Notifications switch registers with `muted: true` and then gets nothing; below it one switch per kind, sent as `off`: questions, approvals, done, errors and limits, back from Later, to-do reminders, logins and handovers; `NOTIFY_KINDS`, `kindOf`, `wants`, iOS `Push.kinds`); `scripts/push-key.sh` sets the key on a server. Without the app's key here, the public app (TestFlight) is reached through the push relay (`push-relay/`, a Cloudflare Worker of the Taskdesk team at push-relay.taskdesk.dev/api/taskdesk-push, its README is the spec; `server/pushrelay.ts`, `registerPhone`/`sendViaRelay` in `push.ts`): end-to-end sealed with an AES key the phone gives only its server (`ios/Taskdesk/PushSeal.swift`, opened on the phone by the notification service extension `ios/TaskdeskNotify`, Keychain group from the XcodeGen variable `TASKDESK_PUSH_GROUP` in `ios/project.yml`); the relay and Apple see only "A task needs you", a blob, the badge and an opaque collapse id; the Play Android app the same without the Firebase key of its project (the phone sends `project` and `key`; the sealed FCM data map goes as a data message with only `e`, opened by `android/…/push/PushSeal.kt`; the relay's `FCM_KEY` secret, its GET says `fcm`: the project it serves); `TASKDESK_PUSH_RELAY=off` turns it off; a phone with several saved servers registers with each and sends `sid` (its id for that server, docs/multi-server-push.md): `push.ts` keeps it on the device and every push carries it top-level (through the relay inside the sealed blob), with thread-id and collapse id `<sid8>:<taskId>` (`sidOf`, `sid8`, `groupId`, `withSid`; with `badgeSum` (more than one saved server) the count goes only inside the payload as `badge`, never `aps.badge`, and a badge-only push becomes a silent one: `forDevice`; the phones check theirs against `server/pushsid.cases.json`); the relay keeps one row per sign-up, at most 8 per token (migration `0003_several_servers.sql`); the website's privacy.html `#push-relay` (repository taskdeskdev/website) says what it keeps (change them together). Tests `push-relay/relay.test.mjs`, `server/pushrelay.test.ts` (writes `server/pushseal.cases.json`, opened by iOS `PushSealTests`, and `server/pushseal.fcm.cases.json`, opened by Android `PushSealTest`).

See also (notes that name the same files; read them before you change shared rules): `setup-without-ssh`.
