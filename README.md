# Inventra — Power World equipment inventory

Vue 3 + TypeScript + Vuetify, talking directly to Firebase (Auth and Firestore; runs on the free Spark plan, photos are stored compressed in Firestore). There is no backend server: Firestore security rules are the trusted layer. Project rules: [CLAUDE.md](CLAUDE.md). Design log: [docs/DECISIONS.md](docs/DECISIONS.md).

## One-time Firebase setup (dev project)

1. In the [Firebase console](https://console.firebase.google.com) create a project named **inventra-dev**.
2. **Build > Authentication > Get started**, enable **Email/Password**.
3. **Build > Firestore Database > Create database**, production mode, location `asia-south1` (Mumbai). Do this before the first deploy, or the CLI creates it in the US and the location cannot be changed.
4. **Project settings > Your apps > Add app > Web**. Copy the config values into `.env.local` (see `.env.example`).
5. **Project settings > Service accounts > Generate new private key**. Save it as `.secrets/service-account.json` (gitignored, never commit it).

Use a separate project for production later. Local dev must never point at production.

## Run

```sh
npm install
npx firebase login          # once
npm run deploy:rules        # push firestore.rules and indexes to the dev project
npm run seed                # demo data, dev project only
npm run dev                 # http://localhost:5173
```

Demo logins (password `Passw0rd!`): `super@pw.test`, `admin@pw.test`, `approver@pw.test`, `manager@pw.test` (Branch 1 and 2), `tech@pw.test`.

The seed also adds two repair jobs: an urgent, out-of-service treadmill at Branch 1 assigned to the technician, and a cracked mirror at Branch 2 waiting to be assigned.

### Try the repair flow

1. `manager@pw.test`: **Repair jobs → Report a problem**, pick a Branch 1 machine, tick _Out of service_, add a photo. The machine shows _Under repair_.
2. `admin@pw.test`: open the job (also in the bell), **Assign** to the technician.
3. `tech@pw.test`: **My jobs** → open it → **Start work** → **Mark completed** with work done, parts and cost.
4. `manager@pw.test`: **Confirm and close**. The machine is back _In use_ and its history shows `… Repaired by … Ref JOB-…`.

The seed also adds three suppliers (ABC Fitness Supplies, Fitness Tech Services, Lanka Glass & Mirrors).

### Try the bill flow

1. `admin@pw.test`: **Bills → Upload bill**, pick a supplier, fill the bill number, date and amount, attach a PDF or photo, optionally link equipment or stock lines, **Save**. The bill page opens as _Pending approval_.
2. Still as admin, on the bill page: **+ Equipment** or **+ Stock** creates items already linked to the bill.
3. `approver@pw.test`: **Approvals** (badge shows what is waiting), open the bill, **Approve** (or **Reject** with a reason; the uploader can then fix and resubmit). The approval is stamped _R. Perera (Finance Manager)_ from the approver's profile, and the linked items' history gains `Purchased from … Bill BILL-… approved by R. Perera (Finance Manager)`.

### Try the disposal flow

1. `admin@pw.test`: open a machine → **Dispose**, choose _Scrapped_ or _Sold_ (buyer and amount), give a reason → **Request disposal**. Nothing moves yet; the machine shows _Disposal pending_. Stock disposals work the same from a category or the Transfers dialog with _Scrap_ as destination.
2. `approver@pw.test`: **Approvals → Disposals → Approve**. The machine moves to Scrap in one transfer (`TRF-…`) with status _Scrapped_ or _Sold_. Rejecting changes nothing.

### Migrating Phase 1 supplier text

Phase 1 kept a free-text supplier on equipment. `npx tsx scripts/migrate-suppliers.ts` prints what it would change; add `--apply` to create the supplier records and link the equipment. It uses `.secrets/service-account.json` (or `GOOGLE_APPLICATION_CREDENTIALS`), so it can be run once against production.

## Checks

`npm run typecheck`, `npm run lint`, `npm test`. CI runs all three on every pull request.

`npm run test:e2e` runs the real service code (transfers, import, the full repair-job flow with each role, bills and disposals with approval) against the dev project as the demo admin, using throw-away fixtures it cleans up.

`npm run check:rules` checks the deployed Firestore rules against the dev project as each demo user (run after `npm run deploy:rules`).

## Deploy

`npm run deploy` builds the app and deploys hosting, rules and indexes to the project in `.firebaserc` (the dev project).

Staging and production deploy from GitHub Actions on every push to `main` (`.github/workflows/deploy.yml`). A nightly encrypted Firestore backup runs too (`backup.yml`). Both stay idle until set up: see [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md), the "Deploying" and "Backups and restore" sections. New projects are bootstrapped with `scripts/bootstrap.ts` (the Scrap location and the first super admin, no demo data).

## Monitoring

- **Errors:** uncaught errors in the app are saved to the `errors` collection. Super admins see them under **Settings → App errors**.
- **Email:** `scripts/mailer.ts` emails new notifications through the cPanel mailbox, run every 5 minutes by `.github/workflows/mailer.yml` (see the admin guide, "Email").
- **Usage:** Google Analytics page views are on when `VITE_FIREBASE_MEASUREMENT_ID` is set.

## Guides

- [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md): day-to-day administration, deploying, backups.
- [docs/DECISIONS.md](docs/DECISIONS.md): design decisions and their reasons.
