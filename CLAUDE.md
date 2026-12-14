# Power World Inventory System — project context

Claude in the IDE reads this file automatically at the start of every session. Phase prompts are in `docs/prompts/`.

## What we are building

An equipment inventory system for Power World Fitness Centers, a multi-branch gym chain in Sri Lanka. It tracks every piece of gym equipment across locations: what each location holds, every transfer between locations, the repair record of each machine, suppliers and their bills, and the final outcome of retired equipment (scrapped or sold).

## Tech stack

> Assumed to match our other Power World apps. If we choose differently, change this block only and tell Claude.

- Frontend: Vue 3 + TypeScript + Vite, Vue Router, Pinia
- UI: Vuetify 4 (MIT), mobile-friendly layouts. PrimeVue was rejected: v5 is commercially licensed.
- Backend: **none of our own**. The Vue app talks to Firebase directly: Authentication, Cloud Firestore, Cloud Storage (photos, bills). Multi-document changes (transfers, approvals) run as Firestore transactions from the client; Firestore security rules are the trusted guard. No Cloud Functions.
- Hosting: Firebase Hosting, deployed by GitHub Actions
- Testing: Vitest for unit tests (keep business logic in pure functions so it is testable without Firebase)
- Local dev: a separate `inventra-dev` Firebase project (no emulators); never point local dev at production

## Core domain rules (never break these)

1. **Two tracking modes per item type.**
   - `quantity`: counted per category per location (dumbbells by weight, plates by weight, mirrors by size, carpets, attachments).
   - `individual`: one record per physical unit with its own history (single-station machines, ellipticals, cross trainers, other machines, benches).
   - Admins create item types and choose the mode. No code change is ever needed to add a new type or category.
   - A type's tracking mode is locked once any stock or asset of that type exists.
2. **Locations** are created by admins. A system location **Scrap** always exists and cannot be renamed or deleted.
3. **Transfers are stored once** and shown in four views: the asset's or category's history, the source location's "Transfers out", the destination location's "Transfers in", and the global Transfers page.
4. **A transfer is atomic**: stock leaves the source and arrives at the destination in one transaction, or nothing changes. Quantity cannot go below zero.
5. **History is append-only.** Transfers and history entries are never edited or deleted. A mistake is corrected by a new reversing entry.
6. **Every write records who and when** (user id, display name, role, server timestamp).
7. **Approvals use the logged-in user's identity** (name and designation from their profile), never typed text.
8. **Security is enforced by Firestore/Storage security rules**, not just hidden in the UI. Rules read the caller's roles from `users/{uid}`.

## Roles

| Role             | Can do                                                                          |
| ---------------- | ------------------------------------------------------------------------------- |
| super_admin      | Everything, incl. users, roles, locations, item types, settings                 |
| admin            | Items, transfers, jobs, suppliers, bills upload, all reports                    |
| approver         | Approve/reject bills and disposals, view reports                                |
| location_manager | Own location(s) only: view items and transfers, report repairs, confirm receipt |
| technician       | View and update jobs assigned to them                                           |

A user can have several roles and several locations.

## Reference numbers

Human-readable, sequential per year, generated inside a Firestore transaction on a `counters` doc: `TRF-2026-0001` (transfer), `JOB-2026-0001` (repair job), `BILL-2026-0001` (bill), asset tags `PW-<TYPECODE>-0001`.

## How to work in this repo

- Before writing code for a phase, read this file and `docs/PLAN.md` if present, then propose a short plan and wait for my OK.
- Work in small steps. After each step: run type-check, lint and tests; fix failures; summarise what changed; commit with a clear message.
- Ask me when a requirement is ambiguous instead of guessing. List assumptions you made.
- Keep a `docs/DECISIONS.md` log of notable design decisions.
- Never commit secrets. Use `.env.local` and Firebase config via environment variables.
- Dates shown in Asia/Colombo time, format `11 Dec 2026, 10:45`. Currency LKR.
