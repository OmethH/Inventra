# Design decisions

Newest at the bottom. Each entry: what, why, and when to revisit.

## Phase 1

1. **UI library: Vuetify 4.** PrimeVue 5 moved to a commercial licence (free tier only for orgs with <10 employees). Vuetify is MIT and has a capable data table.
2. **Functions region `asia-south1` (Mumbai).** Closest Firebase region to Sri Lanka. App calls `getFunctions(app, 'asia-south1')`.
3. **Emulator project id `demo-inventra`.** `demo-*` ids can never reach a real project, so local dev and the seed script cannot touch production.
4. **Shared code lives in `functions/src/shared/`** (types, display formatters) and the app imports it via `@shared/*`. Functions deploy only their own folder, so shared code must live inside it.
5. **History is stored as structured data, rendered by one formatter** (`shared/format.ts`). The four transfer views and exports all use it, so wording can't drift.
6. **Role and location access come from custom claims** (`roles`, `locationIds`), mirrored in `users/{uid}`. The app watches its own user doc and refreshes the token when it changes, so role changes apply without re-login.
7. **`firebase-tools` is a dev dependency**, not a global install, so CI and every machine use the same version. Java 21+ is still needed for the Firestore emulator.
8. **One-step transfers in Phase 1.** `Transfer.status` is a field so Phase 4's `in_transit` needs no migration.
