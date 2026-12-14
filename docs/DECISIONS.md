# Design decisions

Newest at the bottom. Each entry: what, why, and when to revisit.

## Phase 1

1. **UI library: Vuetify 4.** PrimeVue 5 moved to a commercial licence (free tier only for orgs with <10 employees). Vuetify is MIT and has a capable data table.
2. _(superseded by 9)_
3. _(superseded by 9)_
4. **Shared types and formatters live in `src/shared/`**, used by the app and the seed script.
5. **History is stored as structured data, rendered by one formatter** (`shared/format.ts`). The four transfer views and exports all use it, so wording can't drift.
6. _(superseded by 9)_
7. **`firebase-tools` is a dev dependency**, used only to deploy rules, indexes and hosting.
8. **One-step transfers in Phase 1.** `Transfer.status` is a field so Phase 4's `in_transit` needs no migration.
9. **No backend, no emulators (changed 14 Dec 2026 at the owner's request).** The app writes to Firestore directly; development uses a separate `inventra-dev` project.
   - Roles and locations are read from `users/{uid}` by both the app and the rules (no custom claims, which need a server). Role changes apply instantly.
   - Transfers, counters and history writes are client-side Firestore transactions. Rules enforce _who_ may write and _shape_ (create-only history and transfers, quantity >= 0, Scrap protected, tracking-mode lock), but cannot prove a transfer doc matches its stock changes. That is acceptable because only admins can transfer; revisit if a less-trusted role ever gets write access.
   - Users are created by the super_admin from the app through a secondary Firebase app instance, so the admin stays signed in.
   - Email/password sign-up cannot be switched off without a backend, so anyone with the public API key could create an Auth account. Such accounts have no `users` profile, and rules and the app deny everything to them.
   - No automated rules tests (they need the emulator). Rules are checked by hand against the dev project.
10. **Dev Firestore is in `nam5` (US)**, created automatically by the first rules deploy. Location is permanent; fine for dev. **Production must be created in `asia-south1` before its first deploy.**
