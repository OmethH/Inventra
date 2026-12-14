# Phase 4 master prompt — Stock checks, QR labels, maintenance and reporting

Copy everything below the line into Claude in your IDE, in the repo where Phases 1–3 are complete and merged. This phase is a set of independent features: you can paste the whole prompt, or delete the sections you don't want yet.

---

You are building **Phase 4** of the Power World Inventory System. Read `CLAUDE.md` and `docs/DECISIONS.md` first and review the existing code. This phase adds features that make day-to-day use easier and the data more trustworthy. Each feature below is independent: build and commit them one at a time, in the order I approve.

## Before you write code

1. Propose the data changes, functions, rules and pages for each feature, and a recommended order.
2. Wait for my approval, then build one feature at a time. Commit after each with tests passing.

## Feature A — Stock checks (audits)

- An admin starts a stock check for one location (or all). It snapshots expected quantities and assets at that moment.
- The location manager counts on their phone: for each category enter the counted quantity; for each asset mark present / missing / damaged (scanning QR if Feature B is done).
- Differences are listed for review. An admin (or approver, if configured) confirms; confirmed differences create **adjustment** history entries on the category or asset (`Stock check SC-2026-0004: counted 18, expected 20, adjusted −2. Reason: …`) and update quantities in one transaction.
- Stock check history per location, exportable.

## Feature B — QR labels

- Generate printable QR labels (A4 sheet of labels, choose size) for selected assets, showing the asset tag and name. Each QR encodes a link to the asset page.
- Scanning (phone camera, in-app scanner page) opens the asset with quick actions: view history, report a problem, confirm received transfer, mark counted in a stock check.
- Optional QR per location-category for quantity items (e.g. a label on the dumbbell rack).

## Feature C — Two-step transfers (send and receive)

- Add a setting (on/off, or per location) for two-step transfers.
- When on: `createTransfer` moves items to an **In transit** state (status `in_transit`, items not counted at either location's on-hand stock, shown in a separate "In transit" section).
- The destination manager confirms receipt (all, or with quantities received and a note for damage/shortfall). Shortfalls create an adjustment entry and notify admins.
- Status `completed` on receipt. Existing one-step transfers keep working when the setting is off.

## Feature D — Preventive maintenance

- Maintenance plans per item type or per asset: task name, interval (days or months), checklist.
- A scheduled Cloud Function (daily) creates repair-style jobs of kind `maintenance` when due, assigned to a default technician or supplier.
- Asset page shows next maintenance date; overdue items highlighted on the Jobs page.

## Feature E — Warranty awareness

- When a job is reported on an asset still under warranty, show a banner with the supplier and warranty end date, and let the admin assign the job to that supplier in one click.
- Report: assets with warranty ending in the next 30/60/90 days.

## Feature F — Dashboard and advanced reports

- Home dashboard (role-aware): equipment count by location and type, open jobs by status and age, top machines by downtime, transfers this month, pending approvals, spend by supplier this year.
- Asset register report: every asset with purchase cost, age, location, status, total repair cost to date — for finance and audits.
- Repair vs replace hint: flag assets whose total repair cost exceeds a configurable % of purchase cost.
- All reports exportable to Excel and PDF.

## Feature G — Production readiness

- Deploy workflow (GitHub Actions → Firebase Hosting, Functions, rules and indexes) on merge to `main`, with a staging project first.
- Scheduled Firestore backups.
- Error monitoring and basic usage logging.
- A short admin guide (`docs/ADMIN_GUIDE.md`): adding item types and categories, onboarding a new branch, running a stock check, approvals.

## Definition of done for Phase 4

- [ ] Each built feature has tests (functions and rules) and works with seed data in the emulator.
- [ ] Turning Feature C off restores one-step behaviour without data problems.
- [ ] All earlier tests pass; CI green; README, DECISIONS and ADMIN_GUIDE updated.

When each feature is finished, summarise what was built, how to try it, and any follow-ups.
