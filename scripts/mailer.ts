// Emails new in-app notifications, through the Inventra mailbox on cPanel (SMTP). Run it every few
// minutes (GitHub Actions: .github/workflows/mailer.yml; or a cPanel cron job). Each run sends what
// was raised since the last run and remembers where it got to in mail/state (closed to the app).
// The first run only sets that starting point, so old notifications are never emailed.
//
//   npx tsx scripts/mailer.ts              send what's new
//   npx tsx scripts/mailer.ts --dry-run    show what would be sent; send nothing, remember nothing
//   npx tsx scripts/mailer.ts --test <to>  send one test email (checks the mailbox settings)
//
// Env: GOOGLE_APPLICATION_CREDENTIALS (service-account key; defaults to .secrets/service-account.json),
// SMTP_HOST, SMTP_PORT (465), SMTP_USER, SMTP_PASS, APP_URL (the app's address, for links in emails).
import { readFileSync } from 'node:fs'
import { cert, initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import nodemailer from 'nodemailer'
import type { AppNotification, UserProfile } from '../src/shared/types'
import { emailFor, recipientsFor } from './mailer-lib'

const env = (k: string, d?: string) => {
  const v = process.env[k] || d
  if (!v) throw new Error(`Missing ${k}`)
  return v
}
const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const port = Number(env('SMTP_PORT', '465'))
const mail = nodemailer.createTransport({
  host: env('SMTP_HOST'),
  port,
  secure: port === 465,
  auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') },
})
const from = { name: 'Inventra', address: env('SMTP_USER') }

if (args[0] === '--test') {
  const to = env('TEST_TO', args[1])
  await mail.sendMail({
    from,
    to,
    subject: 'Inventra test email',
    text: 'The Inventra mailbox settings work.',
  })
  console.log(`Test email sent to ${to}`)
  process.exit(0)
}

const appUrl = env('APP_URL')
const key = JSON.parse(
  readFileSync(
    process.env.GOOGLE_APPLICATION_CREDENTIALS ?? '.secrets/service-account.json',
    'utf8',
  ),
)
initializeApp({ credential: cert(key) })
const db = getFirestore()
const stateRef = db.doc('mail/state')
const state = (await stateRef.get()).data() as { lastCreatedAt: Timestamp } | undefined
if (!state) {
  if (!dryRun) await stateRef.set({ lastCreatedAt: Timestamp.now() })
  console.log('First run: emails start from now.')
  process.exit(0)
}

const news = await db
  .collection('notifications')
  .where('createdAt', '>', state.lastCreatedAt)
  .orderBy('createdAt')
  .limit(100)
  .get()
if (news.empty) process.exit(0)
const users = (await db.collection('users').get()).docs.map((d) => ({
  id: d.id,
  ...(d.data() as UserProfile),
}))
const events = (await db.doc('settings/notifications').get()).data()?.events ?? {}

let sent = 0
for (const d of news.docs) {
  const n = d.data() as AppNotification & { createdAt: Timestamp }
  const to = recipientsFor(n, users, events)
  const { subject, text } = emailFor(n, appUrl)
  if (dryRun) {
    console.log(`${subject}\n  -> ${to.join(', ') || '(nobody)'}`)
    continue
  }
  // ponytail: if a send fails mid-list, the next run repeats this notification for everyone on it.
  for (const t of to) {
    await mail.sendMail({ from, to: t, subject, text })
    sent++
  }
  await stateRef.set({ lastCreatedAt: n.createdAt })
}
console.log(`${news.size} notification(s), ${dryRun ? 'dry run' : `${sent} email(s) sent`}`)
process.exit(0)
