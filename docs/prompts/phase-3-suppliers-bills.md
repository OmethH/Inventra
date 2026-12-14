# Phase 3 master prompt — Suppliers, bills and approvals

Copy everything below the line into Claude in your IDE, in the repo where Phases 1 and 2 are complete and merged.

---

You are building **Phase 3** of the Power World Inventory System. Read `CLAUDE.md` and `docs/DECISIONS.md` first, then review the existing code so you follow its patterns. This phase adds a supplier directory, bill uploads linked to suppliers and items, an approval workflow for bills, and approval for disposing of equipment (moving to Scrap).

## Before you write code

1. Summarise the parts of the existing code this phase touches (item creation, the `supplierId` placeholder, the Scrap transfer TODO hook, notifications, roles).
2. Propose collections, functions, rule changes, pages and step order. Include how you will migrate any existing plain-text supplier values from Phase 1.
3. Wait for my approval, then build step by step. Commit after each step with tests passing.

## Step 1 — Supplier directory

- `suppliers` collection: name, contactPerson, phone, email, address, supplies (equipment, parts, servicing — multi-select), notes, active.
- Suppliers list (search, filter by what they supply) and supplier detail page with tabs: **Details**, **Bills**, **Items supplied**, **Repair jobs** (jobs done by this supplier, if any).
- Replace the Phase 1 supplier placeholder: when adding an asset or stock, pick the supplier from a searchable dropdown (with "add new supplier" inline for admins). Migrate existing values.
- Repair jobs (Phase 2) can optionally be assigned to a supplier that offers servicing.

## Step 2 — Bills

- `bills` collection: billNo (`BILL-YYYY-NNNN`, internal) and supplierBillNo (the supplier's number), supplierId, billDate, amount (LKR), narration, file (PDF or image in Cloud Storage, max 10 MB), linkedAssetIds[], linkedStockLines[] (categoryId, locationId, quantity), uploadedBy, uploadedAt, status (`pending_approval`, `approved`, `rejected`), approval { by (id, name, designation, from the user profile), at, note } or rejection { by, at, reason }.
- **Upload bill** flow from the supplier page: upload file, enter details, then either link existing items or add new items directly from the bill (pre-filling supplier, purchase date and cost).
- Uploaded bills cannot be edited after approval. While pending, the uploader can edit or withdraw.
- Bill viewer shows the file inline (PDF/image preview) beside its details.
- Warn if the same supplier + supplierBillNo already exists (duplicate check).

## Step 3 — Bill approval

- Only users with the `approver` role see **Approve** and **Reject** buttons. Callable functions `approveBill` and `rejectBill` check the role server-side.
- The approver's name and designation are taken from their logged-in profile and stored on the bill. **No typed names.**
- Rejecting requires a reason; the uploader can fix and resubmit (keeps the history of each decision).
- **Approvals** page: pending bills (and pending disposals, Step 4) with count badge in the sidebar.
- Notifications (using Phase 2's NotificationService and settings): bill uploaded → approvers; approved/rejected → uploader.
- Show on each linked asset's history: `Purchased from ABC Fitness Supplies. Bill BILL-2026-0003 approved by R. Perera (Finance Manager)`.

## Step 4 — Disposal approval (moving to Scrap)

- Replace the Phase 1 TODO: moving an asset (or stock) to Scrap now creates a **disposal request** (`disposals` collection: assetId or stock line, fromLocationId, outcome scrapped/sold, buyer, amount, reason, requestedBy, status).
- The asset stays at its location with a "Disposal pending" badge until an approver approves; approval runs the transfer to Scrap in the same transaction and writes the final-outcome history entry. Rejection leaves it unchanged with the reason recorded.
- Disposal approvals appear on the Approvals page and notify approvers.

## Step 5 — Reports

- Spend per supplier (date range), bills list with status filters, disposals list with outcomes and amounts. All exportable to CSV/Excel like earlier phases.

## Definition of done for Phase 3

- [ ] Admin adds a supplier, uploads a bill, links or creates items from it; an approver approves it; the approval shows the approver's real name and designation.
- [ ] A non-approver cannot approve via UI or by calling the function directly (tested).
- [ ] Moving to Scrap requires approval; approved disposals move the asset and record the outcome; rejected ones change nothing (tested).
- [ ] Storage rules restrict bill files to authorised roles.
- [ ] All earlier tests pass; CI green. README and DECISIONS updated.

## Out of scope for this phase

Stock checks, QR labels, preventive maintenance, dashboards, accounting integration.

When finished, summarise what was built, how to walk through the bill and disposal flows with seed data, known limitations, and decisions I need to make before Phase 4.
