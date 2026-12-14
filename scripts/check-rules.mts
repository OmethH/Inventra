// Checks the deployed Firestore rules against the DEV project, signed in as each seeded demo user.
// Stands in for emulator rules tests (we run without emulators). Run after `npm run deploy:rules`:
//   npm run check:rules
// Every write it makes is reverted or denied, so it is safe to run repeatedly.
import { readFileSync } from 'node:fs'
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import {
  doc,
  getDoc,
  getDocs,
  collection,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
  setLogLevel,
  type Firestore,
} from 'firebase/firestore'

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.includes('='))
    .map((l) => [
      l.slice(0, l.indexOf('=')).replace('VITE_FIREBASE_', ''),
      l.slice(l.indexOf('=') + 1),
    ]),
)
if (!env.PROJECT_ID?.includes('dev')) throw new Error(`Refusing to run against "${env.PROJECT_ID}"`)
const config = {
  apiKey: env.API_KEY,
  authDomain: env.AUTH_DOMAIN,
  projectId: env.PROJECT_ID,
  appId: env.APP_ID,
}
const PASSWORD = 'Passw0rd!'
setLogLevel('silent') // denied writes are expected; the PASS/FAIL lines say what matters

interface Session {
  db: Firestore
  uid: string
  name: string
  role: string
  app: FirebaseApp
}
async function as(who: string): Promise<Session> {
  const app = initializeApp(config, who)
  const { user } = await signInWithEmailAndPassword(getAuth(app), `${who}@pw.test`, PASSWORD)
  const db = getFirestore(app)
  const p = (await getDoc(doc(db, 'users', user.uid))).data()!
  return { db, uid: user.uid, name: p.name, role: p.roles[0], app }
}
const stamp = (s: Session) => ({ id: s.uid, name: s.name, role: s.role })
const updatedBy = (s: Session) => ({ updatedBy: stamp(s), updatedAt: serverTimestamp() })

let failed = 0
async function check(label: string, expect: 'allow' | 'deny', fn: () => Promise<unknown>) {
  let outcome: 'allow' | 'deny'
  try {
    await fn()
    outcome = 'allow'
  } catch (e) {
    if ((e as { code?: string }).code !== 'permission-denied') throw e
    outcome = 'deny'
  }
  const ok = outcome === expect
  if (!ok) failed++
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${expect.padEnd(5)} ${label}${ok ? '' : `  (got ${outcome})`}`,
  )
}

const anon = getFirestore(initializeApp(config, 'anon'))
const superA = await as('super')
const admin = await as('admin')
const manager = await as('manager')
const tech = await as('tech')
const managerRef = (s: Session) => doc(s.db, 'users', manager.uid)
const original = (await getDoc(managerRef(superA))).data()!

console.log('\nUsers')
await check('signed-out read of a profile', 'deny', () => getDoc(doc(anon, 'users', admin.uid)))
await check('manager reads own profile', 'allow', () => getDoc(managerRef(manager)))
await check('manager reads another profile', 'deny', () =>
  getDoc(doc(manager.db, 'users', admin.uid)),
)
await check('technician lists users', 'deny', () => getDocs(collection(tech.db, 'users')))
await check('admin lists users', 'allow', () => getDocs(collection(admin.db, 'users')))
await check('super_admin edits a user', 'allow', () =>
  updateDoc(managerRef(superA), { designation: 'Rules check', ...updatedBy(superA) }),
)
await check('super_admin restores the user', 'allow', () =>
  updateDoc(managerRef(superA), { designation: original.designation, ...updatedBy(superA) }),
)
await check('admin edits a user', 'deny', () =>
  updateDoc(managerRef(admin), { designation: 'x', ...updatedBy(admin) }),
)
await check('manager grants themselves admin', 'deny', () =>
  updateDoc(managerRef(manager), { roles: ['admin'], ...updatedBy(manager) }),
)
await check('super_admin edit with a forged stamp', 'deny', () =>
  updateDoc(managerRef(superA), {
    designation: 'x',
    updatedBy: { ...stamp(superA), name: 'Someone else' },
    updatedAt: serverTimestamp(),
  }),
)
await check('super_admin changes a user email', 'deny', () =>
  updateDoc(managerRef(superA), { email: 'new@pw.test', ...updatedBy(superA) }),
)
await check('super_admin deactivates themselves', 'deny', () =>
  updateDoc(doc(superA.db, 'users', superA.uid), { active: false, ...updatedBy(superA) }),
)
await check('super_admin removes own super_admin role', 'deny', () =>
  updateDoc(doc(superA.db, 'users', superA.uid), { roles: ['admin'], ...updatedBy(superA) }),
)
const profile = (s: Session) => ({
  name: 'Fake',
  email: 'fake@pw.test',
  designation: '',
  phone: '',
  roles: ['admin'],
  locationIds: [],
  active: true,
  createdBy: stamp(s),
  createdAt: serverTimestamp(),
  ...updatedBy(s),
})
await check('admin creates a profile', 'deny', () =>
  setDoc(doc(admin.db, 'users', 'rules-check-fake'), profile(admin)),
)
await check('signed-in user without profile-role creates own profile', 'deny', () =>
  setDoc(doc(tech.db, 'users', tech.uid), profile(tech)),
)
await check('super_admin creates profile with unknown role', 'deny', () =>
  setDoc(doc(superA.db, 'users', 'rules-check-fake'), { ...profile(superA), roles: ['owner'] }),
)

console.log('\nLocations')
await check('manager reads own location (b1)', 'allow', () =>
  getDoc(doc(manager.db, 'locations', 'b1')),
)
await check('manager reads other location (b3)', 'deny', () =>
  getDoc(doc(manager.db, 'locations', 'b3')),
)
await check('technician reads a location', 'deny', () => getDoc(doc(tech.db, 'locations', 'b1')))
await check('admin lists locations', 'allow', () => getDocs(collection(admin.db, 'locations')))
await check('super_admin renames a location (Step 3 not built yet)', 'deny', () =>
  updateDoc(doc(superA.db, 'locations', 'b3'), { name: 'x', ...updatedBy(superA) }),
)

for (const s of [superA, admin, manager, tech]) await deleteApp(s.app)
console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll rules checks passed')
process.exit(failed ? 1 : 0)
