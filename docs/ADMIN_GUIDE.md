# Inventra admin guide

For the people who run Inventra day to day: super admins and admins. Each section is a short checklist. Menu names are as they appear in the app's sidebar.

## Adding item types and categories

Only a **super admin** can add or change item types. Admins can view them under **Item types**.

1. Go to **Item types → Add item type**.
2. Enter a name (e.g. _Kettlebell_) and a short **code** (e.g. `KB`).
   - The code can't be changed later.
   - For individually tracked types, the code is part of every asset tag, e.g. `PW-KB-0001`.
3. Choose the **tracking mode**:
   - **Quantity**: counted per category per location. Use it for dumbbells, plates, mirrors and mats.
   - **Individual**: one record per machine, with its own history, photos and repairs.

   Choose carefully. The mode locks as soon as any stock or equipment of the type exists.

4. For a quantity type, add its **categories** in the same dialog, e.g. `8 kg`, `12 kg`, `16 kg`.
   - Use the arrows to set the order.
   - A category that's no longer bought can be made **inactive**. Its history stays.
5. Save. The new type appears straight away in **Equipment** or **Stock**, in imports and in reports. No code change is needed.

Item types and categories are never deleted, because history refers to them. Make one inactive instead.

## Onboarding a new branch

1. **Locations → Add location** (super admin).
   - Give it a name, a short code (e.g. `B5`) and a type.
   - The code can't be changed later.
2. **Users → Add user** for the branch manager.
   - Give them the **Location manager** role and tick the new location.
   - They sign in with the email and temporary password you set.
   - A manager can only see their own locations.
3. Bring in what the branch already holds, using either route:
   - **Import** (admin): download the template, fill one sheet for equipment and one for stock, upload, fix any rows it flags, then confirm.
   - **Transfers → New transfer**, for items moving from another branch or the store.
4. Optional:
   - Print QR labels for the new equipment: in **Equipment**, tick the machines, then **Labels**.
   - Add the branch to maintenance plans under **Maintenance**.

## Running a stock check

A stock check is a blind count: the counter doesn't see the expected numbers, so the result is an honest count.

1. **Stock checks → Start stock check**, then choose the location, or **All locations** to start one check per location.
2. The branch manager, or whoever counts, opens the check on a phone:
   - Enter the counted quantity for each category.
   - Mark each machine **Present**, **Damaged** or **Missing**. Scanning a machine's QR label while a check is open marks it present.
   - If something was found that isn't on the list, use **Add line**.
3. **Submit for review.**
4. An admin opens the check and sees each difference. An approver can do this too, if that's switched on in **Settings**. Then either:
   - **Send back for recount** with a note, or
   - **Confirm adjustments**. This sets the stock to what was counted and writes an adjustment entry into each category's or machine's history, with the check number and your note. Machines not found are marked **Missing**. If one turns up later, edit it back to _In use_.

Nothing is changed until the check is confirmed. A cancelled check changes nothing.

## Approvals

The approver (e.g. the finance manager) sees a badge on **Approvals** when something is waiting.

- **Bills.** An admin uploads a supplier bill with **Bills → Upload bill**, linking it to the supplier and, if relevant, a repair job.
  - The approver opens it, checks the attached file, and chooses **Approve** or **Reject**, with a note.
  - The decision is recorded with the approver's own name and designation from their profile, never typed in.
- **Disposals.** Scrapping or selling equipment starts as a transfer to **Scrap (dispose)**. That creates a disposal request instead of moving anything.
  - The approver approves it, and only then do the items move to Scrap, marked _Scrapped_ or _Sold_ (with buyer and amount).
  - A rejected request leaves the items where they were.

## Two-step transfers (optional)

**Settings → Two-step transfers.**

- **Off (the default):** a transfer moves items at once.
- **On:** transfers to a branch arrive **In transit**.
  1. The destination's manager opens the transfer and presses **Receive**.
  2. They enter what actually arrived. Any shortfall needs a note.
  3. Stock is counted at the destination only once received, and missing machines are marked _Missing_.

Turning the setting off doesn't strand transfers already in transit: they can still be received.

## Correcting mistakes

History is never edited or deleted.

- **A wrong transfer:** open it and use **Reverse transfer**. The reversal is a new transfer that moves everything back and links to the original.
- **Wrong stock levels:** run a stock check for that location.
- **A machine's details** (serial number, notes and so on): edit the machine. Its location changes only by transfer.

## App errors

**Settings → App errors** (super admin) lists unexpected errors users hit, with who, where and when. Open one to copy the details for the developer, and clear them once dealt with.

## Email

Every notification under the bell is also emailed to the same people from **inventra@powerworldgyms.com**, and to any extra addresses set per event under **Settings → Notifications**. The person who did the action isn't emailed. Emails arrive within about 5 minutes, or later when GitHub is busy.

To switch it on (after production is set up, see Deploying below):

1. In cPanel, under **Email Accounts**, check that `inventra@powerworldgyms.com` exists. Give it a long, random password.
2. In GitHub, go to **Settings → Environments → production** and add:
   - **Variables:**
     - `SMTP_HOST` = `mail.powerworldgyms.com`
     - `SMTP_USER` = `inventra@powerworldgyms.com`
     - `APP_URL` = the app's address, e.g. `https://inventra.web.app`
   - **Secret:** `SMTP_PASS` = the mailbox password.
3. Add a repository variable `MAIL_ENABLED` = `true`.

   The first run only marks the starting point, so old notifications are never emailed.

To check the mailbox settings from a computer with the repo, run:

```
SMTP_HOST=mail.powerworldgyms.com SMTP_USER=inventra@powerworldgyms.com SMTP_PASS='…' npx tsx scripts/mailer.ts --test you@powerworldgyms.com
```

- `--dry-run` lists what would be sent next without sending anything.
- If you change the mailbox password in cPanel, update `SMTP_PASS` in GitHub too.

GitHub pauses scheduled workflows after 60 days with no commits to the repo. If emails stop, open **Actions → Mailer** and re-enable it.

## Moving data from the old inventory system

Done once, after production is set up and before people start using it. The scripts only read the old system.

1. `npx tsx scripts/migrate/export-old.ts <old-project-id>`: copies the old database into `migration/old.json`. Run it on the day, so recent changes come across.
2. `npx tsx scripts/migrate/map.ts --force`: rebuilds `migration/mapping.xlsx`. Skip this if your reviewed mapping is still right; add rows for any new item names instead.
3. Check the spreadsheet: location names and codes, and for each old item name its type, category (counted items) or name and brand (machines).
4. With the production service-account key: `GOOGLE_APPLICATION_CREDENTIALS=<key.json> npx tsx scripts/migrate/import.ts --production`. It takes about 5 minutes, with photos.
5. Read `migration/report.txt`: units per location in the old system against Inventra, and anything skipped.
6. Run a stock check at each branch in the first weeks: the old counts were never verified.

The `migration/` folder holds company data. It is never committed; keep it until you are happy with the result, then delete it.

## Deploying

Pushing to `main` runs the **Deploy** workflow in GitHub Actions:

1. Checks run.
2. The app, Firestore rules and indexes are deployed to **staging**.
3. Then the same is deployed to **production**.

The workflow does nothing until it's set up:

1. Create the Firebase projects.
   - **Production:** create its Firestore database in **asia-south1 (Mumbai)** before anything else, because the location can't be changed later.
   - **Staging:** a separate project, or the dev project.
2. In each project, turn on **Authentication → Email/Password**. Then **Project settings → Your apps → Add web app**.
3. In GitHub: **Settings → Environments** → create `staging` and `production`. In each one, add:
   - **Variables:** `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_APP_ID`, and optionally `VITE_FIREBASE_MEASUREMENT_ID` for Google Analytics page views. All come from that project's web app config.
   - **Secret:** `FIREBASE_SERVICE_ACCOUNT`, the whole JSON key from **Project settings → Service accounts → Generate new private key**.
   - **On `production` only:** add **Required reviewers**, so a person approves each production deploy.
4. Under **Settings → Secrets and variables → Actions**:
   - Add a repository variable `DEPLOY_ENABLED` = `true`.
   - Add a `BACKUP_PASSPHRASE` secret to the `production` environment: a long random phrase. Store it in your password manager.
5. Create the Scrap location and the first super admin in the new project. Run this once from a computer with the repo, using that project's service-account key:
   ```
   GOOGLE_APPLICATION_CREDENTIALS=prod-key.json npx tsx scripts/bootstrap.ts you@powerworldgyms.com "Your Name" "Your designation"
   ```
   - It prints a one-time password. Sign in with it, then use **Forgot password?** on the sign-in page to set your own.
   - Everything else, including locations, item types and users, is then done in the app.
   - Delete the key file afterwards.

## Backups and restore

The **Backup** workflow runs every night at 02:00 Colombo time. It exports every production document to an encrypted file, which is kept for 30 days as a workflow artifact. You can also run it by hand with **Actions → Backup → Run workflow**.

To restore:

1. Download the artifact (`backup.json.enc`) from the workflow run.
2. Decrypt it:
   ```
   openssl enc -d -aes-256-cbc -pbkdf2 -pass pass:'<BACKUP_PASSPHRASE>' -in backup.json.enc -out backup.json
   ```
3. With the target project's service-account key in `GOOGLE_APPLICATION_CREDENTIALS`, run:

   ```
   npx tsx scripts/restore.ts backup.json <project-id>
   ```
   - It overwrites the documents in the backup and deletes nothing.
   - It refuses if the project id doesn't match the key.

   Try a restore into the dev project first.
