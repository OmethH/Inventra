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
   - No emulator rules tests. Instead `npm run check:rules` signs in as each seeded demo user against the dev project and asserts allow/deny for every rule; writes it makes are reverted or denied. Run it after every rules deploy.
10. **Dev Firestore is in `nam5` (US)**, created automatically by the first rules deploy. Location is permanent; fine for dev. **Production must be created in `asia-south1` before its first deploy.**
11. **Users are never deleted, only deactivated.** Without a backend the app cannot disable an Auth login, so deactivation works through the profile: rules deny inactive users everything, and the app signs them out.
12. **Rules verify audit stamps.** `createdBy`/`updatedBy` must carry the caller's own uid, profile name and one of their roles, with server time, so a stamp cannot be forged from the client.
13. **No self-lockout.** A super_admin cannot remove their own super_admin role or deactivate themselves (rules and UI).
14. **Creating a user is two writes** (Auth login, then profile batch). If the second fails, the login is orphaned with no access; delete it in the console. A backend would make it atomic.
15. **Location id = lowercased code** (`B1` → `b1`). Firestore has no unique constraints; using the code as the id makes duplicates impossible, and the code is therefore immutable.
16. **Locations are never deleted**, only deactivated, because transfer history refers to them. Scrap (`scrap`, `system: true`) cannot be updated or deleted at all, and no other location may use type `scrap`.
17. **Managers are assigned on the Users page only.** `locations.managerIds` is derived from user roles + locations in the same batch, so there is one place to edit it.
18. **Managers load their locations one document at a time** (rules allow `get` on their own locations). A list query cannot be proven against `me().locationIds`, and a manager has only a few locations.
19. **Item type id = lowercased code**, like locations. The code is immutable because it is part of asset tags (`PW-TM-0001`).
20. **Tracking-mode lock lives in the rules.** `inUse` starts false, may only go false → true, and once true `trackingMode` cannot change. Admins may set only `inUse` (from the first asset/stock write in Steps 5–6); everything else on a type is super_admin's.
21. **Item types and categories are edited by super_admin only** (CLAUDE.md roles table); admins can view them. Categories are never deleted, only deactivated or renamed, because stock and history refer to them. Duplicate category names are blocked in the app (rules cannot check uniqueness across docs).
22. **"New type needs no code change" is proven by `npm run check:rules`**: it creates a Kettlebell type with 8/12/16 kg categories against the live rules, exercises the lock, and cleans up.
23. **Asset creation is one client transaction**: next number from `counters/assetTag-<CODE>`, the asset, its "Added to system" history entry, and `inUse` on the type. Rules require the tag to match the type code, the counter to move by exactly +1, and (via `getAfter`) the type to be in use when the transaction commits.
24. **Asset status by editing is limited to `in_use` ↔ `in_storage`.** `under_repair` comes from repair jobs (Phase 2), `scrapped`/`sold` from disposal transfers (Step 7 / Phase 3). Location, tag and type are never edited.
25. **Asset photos are deferred.** Cloud Storage on new Firebase projects needs the Blaze plan. `photos[]` exists so adding upload later needs no migration.
26. **`supplierId` holds free text** until Phase 3 replaces it with a supplier picker and migrates the values.
27. **Admins and approvers load all assets and filter in the browser**; managers query `locationId in [their locations]` (rules require it). Fine for a few thousand assets; move filters into queries with indexes if the register outgrows that.
28. **Asset photos live in Firestore**, not Cloud Storage (owner chose to stay on the free plan). Each photo is compressed in the browser to a JPEG of at most 150 KB and stored as a data URL in `assets/{id}/photos/{photoId}`; at most 5 per asset; rules cap the size and type. `Asset.photos[]` stays empty (it was reserved for Storage URLs). Phase 3 bill files (PDFs up to 10 MB) will not fit this way and need a decision then.
29. **`npm test` retries up to twice.** On this Windows machine Vitest 5 intermittently loads a second copy of its runner ("Cannot read properties of undefined (reading 'config')" in `describe`), so no tests run. A real test failure still fails both attempts. Remove the retry if a Vitest upgrade fixes it. Observed pattern: failures cluster for a minute or two after new imports are added while a local `npm run dev` server is re-optimising dependencies; they never occur in CI.
30. **Adding stock is one client transaction**: stock doc `{locationId}_{categoryId}` (created or increased), an `added` entry on the category history (with optional purchase date, total cost and supplier text), and `inUse` on the type. In Step 6 the rules only let quantity go **up**; transfers (Step 7) and stock checks (Phase 4) are the only ways it goes down. Stock docs carry `updatedBy` (rule 6).
31. **Category history carries `locationIds`** (the locations an entry touches). Managers must query it with `array-contains-any` over their locations, and rules only return entries that touch one of them, so a manager never sees another branch's movements.
32. **Stock matrix** is computed in the browser from all visible stock (`buildMatrix`), generic over item types: a new quantity type appears with no code change (unit-tested with kettlebells). Inactive categories show only while they still hold stock; Scrap appears as a column only if it holds stock.
33. **Transfers are client transactions that the rules can fully check.** A transfer records exactly what moves (`assetIds`, `stockQty` = categoryId → qty). Every moved asset/stock doc carries `lastTransferId`, and rules require that transfer to be created in the same transaction (`!exists && existsAfter`), to list the asset or category, to go from the doc's old location to its new one, and to change stock by exactly its quantity (never below 0). A transfer cannot be edited or deleted; the only update is `reversedBy`, set by the reversal created in the same transaction. Location names on a transfer must match the location docs.
34. **Rule cost is constant per transfer** (no per-line `get()`), so bulk transfers stay under Firestore's 20 document-lookups-per-request limit. e2e moves 8 stock lines + 2 assets in one transfer.
35. **Reference numbers per Colombo calendar year** (`counters/transfer-YYYY`). Rules check the format and that the counter only moves by +1, not that the number equals the counter (admins are trusted for that).
36. **Disposal is a transfer to Scrap** with outcome scrapped/sold (+ buyer and amount when sold); the asset gets that status and a `disposal` record. Items leave Scrap only by reversing that transfer, which puts equipment back `in_use`. Phase 3 will put an approval in front of it (TODO hook in `validateTransferInput`).
37. **A reversal cannot be reversed**, and a transfer can be reversed once. To redo a move, make a new transfer.
38. **`npm run test:e2e`** runs the real service code (`createTransfer`, `reverseTransfer`) against the dev project as the demo admin, on isolated fixture locations/types it creates and deletes: single, bulk, insufficient stock (nothing changes), concurrent transfers racing for the same stock (exactly one wins, no oversell), reversal, disposal and un-disposal. Rules-level forgeries are in `npm run check:rules`.
39. **Spreadsheets use `exceljs`** (MIT), loaded only on the Import page and when exporting. The `xlsx` package on npm is frozen at a version with known security problems, and newer SheetJS builds are only on their own CDN. CSV is read and written by our own ~40-line parser.
40. **Bulk import runs row by row through the normal transactions** (`createAsset`, `addStock`), so imported items get their tag, counter, "Added to system" history and type lock exactly like manual entry, and the rules check every row. Rows with errors are shown in a preview and skipped. A row the server rejects is reported and the rest continue. About 0.3 s per row, which is fine for a one-off load of a few thousand rows.
