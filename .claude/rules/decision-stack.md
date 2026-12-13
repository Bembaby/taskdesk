---
paths:
  - "server/stack.ts"
  - "server/stackflow.ts"
  - "server/tools.ts"
  - "web/stack.ts"
  - "web/Stack.tsx"
  - "ios/Taskdesk/Stack.swift"
  - "android/app/src/main/java/dev/taskdesk/mobile/Stack.kt"
---

Decision stack (docs/cards.md "Decision stack"): the `decisions` tool (`server/tools.ts`) puts many prepared decisions up as one `stack` event; the pure rules (add, update, withdraw, order, status, pick with `rev`, undo, when picks go out) are `server/stack.ts`, the effects (the event, the 5 s grace and bundling, `Task.stackDue` across restarts, the message to the agent through runner.ts `send` as a system message, `stackUnfinished` for report_done) `server/stackflow.ts`. The person picks with `stack-pick` / `stack-undo` (`routes/tasks.ts`, never an agent; the phone listener allows both). A waiting stack makes `Task.asking` true (`waitsOnCard` in `store.ts`), so `web/view.ts` needs no change; a turn that ends while cards wait skips the orchestrator (`stackWaitsIn` in `runner.ts`). The stack is not "one open card": `ask_user` never closes it. Tests `server/stack.test.ts`, `server/stackflow.test.ts`.

See also: `cards-web`, `cards-iphone`, `questions-plain-answers`.
