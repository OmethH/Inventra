# How to use these prompts

1. Create the repo (e.g. `pw-inventory`) and put `CLAUDE.md` in its root. Your IDE's Claude reads it every session, so the domain rules are always loaded. Check the **Tech stack** block first and change it if you're not using Vue + Firebase.
2. Open a fresh Claude chat in the IDE and paste the whole of `phase-1-core-inventory.md` (everything below the line).
3. Claude will propose a plan and wait. Read it, answer its questions, then say "go".
4. Let it work step by step. Review each commit; push back if something doesn't match the plan.
5. When a phase's definition-of-done checklist is all ticked, merge, then start a **new** chat for the next phase and paste that phase's prompt.

## Tips

- One phase per chat keeps Claude focused. If a chat gets long, start a new one and say "Continue Phase N from step X; read CLAUDE.md and docs/DECISIONS.md".
- Settle the open questions in the plan doc before Phase 1 (especially one-step vs two-step transfers and who approves bills). Update `CLAUDE.md` with the answers.
- Phase 4 is a menu: delete features you don't need yet before pasting.

| File | Phase |
| --- | --- |
| CLAUDE.md | Shared project context (put in repo root) |
| phase-1-core-inventory.md | Setup, users, locations, item types, equipment, stock, transfers, import, exports |
| phase-2-repairs-notifications.md | Repair jobs, jobs page, repair history, email and in-app notifications |
| phase-3-suppliers-bills.md | Suppliers, bills, bill approval, disposal approval |
| phase-4-extras.md | Stock checks, QR labels, two-step transfers, maintenance, warranty, dashboard, production readiness |
