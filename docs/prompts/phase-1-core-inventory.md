# Phase 1 master prompt — Foundation and core inventory

Copy everything below the line into Claude in your IDE, in the empty (or new) repo that contains `CLAUDE.md`.

---

You are building **Phase 1** of the Power World Inventory System. Read `CLAUDE.md` first; its domain rules are binding. This phase delivers a usable inventory: people can log in, manage locations and item types, add all existing equipment, move it between locations, and see full transfer history everywhere it belongs.

## Before you write code

1. Read `CLAUDE.md`.
2. Propose: the folder structure, the Firestore collections and document shapes, the Cloud Functions you will write, and the order of steps below. Flag anything you think is missing or risky.
3. Wait for my approval, then build step by step. Commit after each step with tests passing.

## Step 1 — Project setup

- Vue 3 + TypeScript + Vite app, Vue Router, Pinia, chosen UI library, ESLint + Prettier.
- Firebase project wiring via env variables; Firebase Emulator Suite (Auth, Firestore, Storage, Functions) configured and a `npm run dev:emu` script.
- Cloud Functions project in TypeScript under `functions/`.
- Vitest set up for app and functions; rules tests run against the emulator.
- Seed script (`npm run seed`) that loads demo users, locations, item types, categories and assets into the emulator.
- GitHub Actions: CI on pull requests (type-check, lint, tests). Leave deploy for later unless I ask.
- App shell: login page, sidebar navigation, top bar with user name and role, responsive for phones.

## Step 2 — Users, roles and authentication

- Email/password sign-in with Firebase Auth. No public sign-up; super_admin creates users.
- `users` collection: name, email, designation, phone, roles[], locationIds[], active flag.
- Roles stored as Firebase custom claims (set by a callable function) and mirrored in the user doc.
- Users admin page (super_admin): create, edit, deactivate, assign roles and locations.
- Route guards in the app and matching Firestore security rules.
- Audit fields on every document: createdBy, createdAt, updatedBy, updatedAt.

## Step 3 — Locations

- `locations` collection: name, code, type (branch, head_office, warehouse, scrap), address, managerIds[], active.
- The **Scrap** location is created by the seed/bootstrap and is protected (no rename, no delete, no deactivate) in rules and UI.
- Locations list and location detail page. Detail page has tabs: **Equipment**, **Stock items**, **Transfers in**, **Transfers out**. (Repairs tab comes in Phase 2.)
- Location managers only see their own locations.

## Step 4 — Item types and categories (configurable)

- `itemTypes`: name, code, trackingMode (`quantity` | `individual`), description, active.
- `categories` (for quantity types): itemTypeId, name (e.g. "10 kg", "1.2 m x 2 m"), sortOrder, active.
- Settings page where admins add/edit types and categories.
- Rule: trackingMode cannot change once any stock or asset of that type exists. Enforce in a function or rules, and show the reason in the UI.
- Adding a new quantity type (e.g. kettlebells with 8/12/16 kg) must need no code change. Write a test that proves it.

## Step 5 — Individual assets (Equipment)

- `assets`: assetTag (auto `PW-<TYPECODE>-0001`), itemTypeId, name, brand, model, serialNo, locationId, status (in_use, under_repair, in_storage, scrapped, sold), condition, purchaseDate, purchaseCost (LKR), warrantyEndDate, supplierId (optional; supplier module comes in Phase 3, keep a plain field now), photos[], notes.
- Add, edit (not location: location only changes by transfer), view.
- Asset detail page with a **History** timeline (subcollection `assets/{id}/history`), starting with an "Added to system" entry.
- Equipment list with search and filters (type, location, status).

## Step 6 — Quantity stock (Stock items)

- `stock` documents keyed by `{locationId}_{categoryId}`: locationId, itemTypeId, categoryId, quantity.
- "Add stock" flow: choose location, type, category, quantity, optional purchase info. Creates a history entry on the category (`categories/{id}/history`).
- Stock list per location and a matrix view: categories down, locations across, quantities in cells.
- Quantity can never go negative (enforced server-side).

## Step 7 — Transfers (the heart of this phase)

- Single callable Cloud Function `createTransfer` does everything in one Firestore transaction:
  - Validates the user may transfer from the source location.
  - For individual assets: asset must be at source and not scrapped/sold; updates its locationId.
  - For quantity lines: source has enough quantity; decrements source stock, increments (or creates) destination stock.
  - Supports **bulk transfers**: several asset lines and category lines in one transfer.
  - Creates one `transfers` doc: transferNo (`TRF-YYYY-NNNN`, sequential per year via a counter doc in the same transaction), date, lines[], fromLocationId, toLocationId, reason/note, createdBy (id, name, role), status `completed`.
  - Writes a history entry to each affected asset and category referencing the transfer.
- Location "Transfers in/out" tabs and the global **Transfers** page query `transfers` by location (denormalise location names onto the doc; add needed composite indexes).
- Display formats (use exactly these):
  - Asset history: `11 Dec 2026: Transferred from Branch 1 to Branch 3 by Kasun. Ref TRF-2026-0001`
  - Category history: `11 Dec 2026: 6 x Dumbbell 10 kg moved from Branch 1 to Branch 3 by Kasun. Ref TRF-2026-0002`
  - Transfers out: `11 Dec 2026: 1 x Treadmill PW-TM-014 sent to Branch 3`
  - Transfers in: `11 Dec 2026: 1 x Treadmill PW-TM-014 received from Branch 1`
  - Transfers page: table No · Date · Item(s) · Qty · From · To · By · Status, filterable by date range, location, item type, user.
- No edit or delete of transfers. Add a **Reverse transfer** action that creates a new transfer the other way, linked to the original.
- Moving an asset to **Scrap** uses the same transfer flow but also requires an outcome (scrapped / sold, buyer, amount) and sets asset status. (Approval for disposals comes in Phase 3; leave a TODO hook.)
- Tests: concurrent transfers of the same stock must not oversell; failed validation changes nothing; history entries appear in all four views.

## Step 8 — Bulk import

- Excel/CSV import for existing equipment (assets and stock), with a downloadable template, a preview showing row errors, and a confirm step. Import writes "Added to system" history entries.

## Step 9 — Basic exports

- Every list page (equipment, stock, transfers, a single asset's or category's history) can export the currently filtered rows to CSV/Excel.

## Definition of done for Phase 1

- [ ] All steps above work in the emulator with the seed data.
- [ ] Security rules tests cover: managers cannot read other locations' data; only admins transfer; nobody can edit/delete transfers or history; Scrap is protected.
- [ ] Transfer function tests cover single, bulk, insufficient stock, concurrent transfers and reversal.
- [ ] Type-check, lint and all tests pass in CI.
- [ ] `README.md` explains setup, emulator use, seeding and deploy.
- [ ] `docs/DECISIONS.md` lists the key decisions you made.

## Out of scope for this phase

Repair jobs, notifications, suppliers, bills, approvals, stock checks, QR labels. Design data shapes so these can be added later without migrations where possible.

When finished, give me a short summary: what was built, how to run it, known limitations, and anything you need me to decide before Phase 2.
