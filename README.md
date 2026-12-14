# Inventra — Power World equipment inventory

Vue 3 + Vuetify + Firebase (Auth, Firestore, Storage, Cloud Functions). Project rules: [CLAUDE.md](CLAUDE.md). Design log: [docs/DECISIONS.md](docs/DECISIONS.md).

## Prerequisites

- Node 22+
- Java 21+ (Firestore emulator), e.g. `winget install Microsoft.OpenJDK.21`

## Setup

```sh
npm install
npm install --prefix functions
cp .env.example .env.local   # defaults point at the emulators
```

## Run locally (emulators only)

```sh
npm run dev
```

This builds functions, starts the Auth/Firestore/Storage/Functions emulators, seeds demo data and starts Vite. (`npm run dev:app` starts Vite alone, for when the emulators are already running via `npm run emu`.)

- App: http://localhost:5173
- Emulator UI: http://localhost:4000
- Demo logins (password `Passw0rd!`): `super@pw.test`, `admin@pw.test`, `approver@pw.test`, `manager@pw.test` (Branch 1 and 2), `tech@pw.test`

Emulator data is reset on every start. Run `npm run seed` against an already-running emulator (`npm run emu`) to load the demo data.

## Checks

| Command             | What                                            |
| ------------------- | ----------------------------------------------- |
| `npm run typecheck` | vue-tsc + functions tsc                         |
| `npm run lint`      | ESLint                                          |
| `npm test`          | unit tests (Vitest)                             |
| `npm run test:emu`  | rules and functions tests against the emulators |

CI runs all four on every pull request.

## Deploy

Not set up yet (Phase 4). Deploying functions needs a real Firebase project on the Blaze plan: fill `.env.local` with its config, set `VITE_USE_EMULATORS=false`, add the project to `.firebaserc`, then `npx firebase deploy`.
