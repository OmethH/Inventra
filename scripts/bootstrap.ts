// First-time setup of a new (e.g. production) project: the Scrap location and the first super admin.
// No demo data. Safe to re-run: existing documents are left alone.
//   GOOGLE_APPLICATION_CREDENTIALS=<project key>.json npx tsx scripts/bootstrap.ts <email> "<Full name>" "<Designation>"
// Creates the sign-in if the email has none yet, and prints a one-time password to change at first sign-in.
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { cert, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'

const [email, name, designation] = process.argv.slice(2)
if (!email || !name || !designation)
  throw new Error('Usage: tsx scripts/bootstrap.ts <email> "<Full name>" "<Designation>"')
const key = JSON.parse(
  readFileSync(
    process.env.GOOGLE_APPLICATION_CREDENTIALS ?? '.secrets/service-account.json',
    'utf8',
  ),
)
initializeApp({ credential: cert(key) })
const db = getFirestore()
const now = FieldValue.serverTimestamp()
const system = { id: 'bootstrap', name: 'System', role: 'super_admin' }
const audit = { createdBy: system, createdAt: now, updatedBy: system, updatedAt: now }

const scrap = db.doc('locations/scrap')
if (!(await scrap.get()).exists) {
  await scrap.set({
    name: 'Scrap',
    code: 'SCRAP',
    type: 'scrap',
    system: true,
    address: '',
    active: true,
    managerIds: [],
    ...audit,
  })
  console.log('Created the Scrap location.')
}

let password = ''
const user = await getAuth()
  .getUserByEmail(email)
  .catch(async () => {
    password = randomBytes(9).toString('base64url')
    return getAuth().createUser({ email, password, displayName: name })
  })
const profile = db.doc(`users/${user.uid}`)
if ((await profile.get()).exists) console.log(`${email} already has a profile; left unchanged.`)
else {
  await profile.set({
    name,
    email,
    designation,
    phone: '',
    roles: ['super_admin'],
    locationIds: [],
    active: true,
    ...audit,
  })
  console.log(`${email} is now a super admin of ${key.project_id}.`)
}
if (password) console.log(`One-time password: ${password}  (sign in and change it)`)
process.exit(0)
