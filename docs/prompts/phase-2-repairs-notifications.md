# Phase 2 master prompt — Repair jobs and notifications

Copy everything below the line into Claude in your IDE, in the repo where Phase 1 is complete and merged.

---

You are building **Phase 2** of the Power World Inventory System. Read `CLAUDE.md` and `docs/DECISIONS.md` first, then look over the existing code (data model, Cloud Functions, rules, history timeline, transfer flow) so you extend it in the same style. This phase lets branch managers report faulty equipment, lets admins assign and track repair jobs to closure, writes every repair into the item's history, and sends notifications for key events.

## Before you write code

1. Summarise how Phase 1 is structured (collections, functions, history, permissions) in a few lines, so I know you understood it.
2. Propose the new collections, functions, rule changes and UI pages, and the step order. Flag anything in Phase 1 you need to change.
3. Wait for my approval, then build step by step. Commit after each step with tests passing.

## Step 1 — Repair jobs data and reporting

- `jobs` collection: jobNo (`JOB-YYYY-NNNN`, server-generated), assetId **or** (locationId + categoryId + quantity affected) so quantity items like a broken mirror can be reported too, locationId, reportedBy (id, name, role), reportedAt, problem description, photos[] (Cloud Storage, compressed client-side, max 5), priority (low, normal, urgent), outOfService (bool), status, assignedTo (user id or external vendor name), assignedAt, statusLog[] (status, note, by, at), workDone, partsUsed, cost (LKR), invoice file (optional), completedAt, closedBy, closedAt.
- Statuses and allowed moves:
  `reported → assigned → in_progress ⇄ waiting_for_parts → completed → closed`, plus `reported/assigned → cancelled` (admin, with reason). Reject other moves server-side.
- **Report a problem** flow for location managers: from their location's equipment or stock, pick the item, describe the issue, attach photos, set out-of-service. Must work well on a phone.
- When outOfService is set on an asset, its status becomes `under_repair`; when the job closes it returns to `in_use` (unless changed).

## Step 2 — Job workflow for admins and technicians

- Callable functions for each transition (`assignJob`, `updateJobStatus`, `completeJob`, `closeJob`, `cancelJob`), each validating role and allowed move, appending to statusLog.
- Admin assigns to a technician user or types an external service company name.
- Technicians see **My jobs** and can move their jobs to in_progress / waiting_for_parts / completed and fill work done, parts, cost.
- Admin or the reporting manager confirms and closes.
- On close, write a **Repair** entry into the asset's history (or the category's history): `12 Dec 2026: Repaired by Nimal (Fitness Tech Services). Belt replaced. Cost LKR 18,500. Ref JOB-2026-0007`.

## Step 3 — Jobs page and location Repairs tab

- **Jobs** page: table No · Item · Location · Reported · Priority · Status · Assigned to · Age (days open), filters for status, location, technician, priority, date range; urgent and out-of-service jobs highlighted.
- Job detail page: problem, photos, full status timeline, assignment, work done, actions allowed for the current user.
- Location detail page gets a **Repairs** tab (open and past jobs).
- Asset detail page shows open jobs at the top and the downtime total (days out of service across all jobs).
- Managers only see their locations' jobs; technicians only their assigned jobs; admins see all. Enforce in rules.

## Step 4 — Notifications

- Firestore-triggered Cloud Functions send email for:
  | Event | Recipients |
  | --- | --- |
  | Transfer created | Managers of source and destination locations, admins |
  | Repair job reported | Admins |
  | Job assigned | Assigned technician, location manager |
  | Job closed | Location manager |
- Use a provider abstraction (`NotificationService`) with an email implementation first (e.g. SendGrid, Resend or SMTP via nodemailer; ask me which). Design it so SMS/WhatsApp can be added later without touching the triggers.
- Recipient rules configurable in a **Settings → Notifications** page (per event: which roles, plus extra email addresses). Store in a `settings/notifications` doc.
- Each email: clear subject with the reference number, short body, link to the record in the app.
- Log each send in a `notificationLog` collection (event, recipients, status, error). Retry failures safely without double-sending.
- Users can see an in-app notification bell for the same events (unread count, mark as read).

## Step 5 — Exports

- Jobs list and repair history export to CSV/Excel with current filters, matching Phase 1's export style.

## Definition of done for Phase 2

- [ ] A manager can report a fault from a phone; an admin assigns it; a technician completes it; the job closes and the repair appears in the item's history with the repairer's name.
- [ ] Invalid status transitions are rejected server-side, with tests.
- [ ] Rules tests cover visibility for managers, technicians and admins.
- [ ] Notification triggers are tested with the emulator and a fake provider; no real emails in tests.
- [ ] All Phase 1 tests still pass; CI green.
- [ ] README and DECISIONS updated.

## Out of scope for this phase

Preventive maintenance schedules, suppliers, bills, approvals. Leave the job model ready to link a supplier and warranty later.

When finished, summarise what was built, how to test the full repair flow with seed data, known limitations, and decisions I need to make before Phase 3.
