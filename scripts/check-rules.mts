// Checks the deployed Firestore rules against the DEV project, signed in as each seeded demo user.
// Stands in for emulator rules tests (we run without emulators). Run after `npm run deploy:rules`:
//   npm run check:rules
// Every write it makes is reverted, denied or cleaned up (via .secrets/service-account.json),
// so it is safe to run repeatedly.
import { readFileSync } from 'node:fs'
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app'
import { cert, initializeApp as initAdmin } from 'firebase-admin/app'
import { getFirestore as getAdminDb } from 'firebase-admin/firestore'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import {
  addDoc,
  doc,
  query,
  where,
  runTransaction,
  getDoc,
  getDocs,
  collection,
  deleteDoc,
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
initAdmin({ credential: cert(JSON.parse(readFileSync('.secrets/service-account.json', 'utf8'))) })
const adminDb = () => getAdminDb()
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
const b3 = (await getDoc(doc(superA.db, 'locations', 'b3'))).data()!
await check('super_admin renames a location', 'allow', () =>
  updateDoc(doc(superA.db, 'locations', 'b3'), { name: 'Rules check', ...updatedBy(superA) }),
)
await check('super_admin restores the name', 'allow', () =>
  updateDoc(doc(superA.db, 'locations', 'b3'), { name: b3.name, ...updatedBy(superA) }),
)
await check('admin renames a location', 'deny', () =>
  updateDoc(doc(admin.db, 'locations', 'b3'), { name: 'x', ...updatedBy(admin) }),
)
await check('super_admin changes a location code', 'deny', () =>
  updateDoc(doc(superA.db, 'locations', 'b3'), { code: 'B9', ...updatedBy(superA) }),
)
await check('super_admin deletes a location', 'deny', () =>
  deleteDoc(doc(superA.db, 'locations', 'b3')),
)
await check('super_admin renames Scrap', 'deny', () =>
  updateDoc(doc(superA.db, 'locations', 'scrap'), { name: 'x', ...updatedBy(superA) }),
)
await check('super_admin deactivates Scrap', 'deny', () =>
  updateDoc(doc(superA.db, 'locations', 'scrap'), { active: false, ...updatedBy(superA) }),
)
await check('super_admin deletes Scrap', 'deny', () =>
  deleteDoc(doc(superA.db, 'locations', 'scrap')),
)
const newLoc = (s: Session, code: string, extra = {}) => ({
  name: 'Rules check',
  code,
  type: 'branch',
  address: '',
  managerIds: [],
  active: true,
  createdBy: stamp(s),
  createdAt: serverTimestamp(),
  ...updatedBy(s),
  ...extra,
})
await check('super_admin creates a second Scrap', 'deny', () =>
  setDoc(doc(superA.db, 'locations', 'scrap2'), newLoc(superA, 'SCRAP2', { type: 'scrap' })),
)
await check('super_admin creates location whose id does not match code', 'deny', () =>
  setDoc(doc(superA.db, 'locations', 'zzx'), newLoc(superA, 'ZZY')),
)
await check('admin creates a location', 'deny', () =>
  setDoc(doc(admin.db, 'locations', 'zzcheck'), newLoc(admin, 'ZZCHECK')),
)
await check('super_admin creates a location', 'allow', () =>
  setDoc(doc(superA.db, 'locations', 'zzcheck'), newLoc(superA, 'ZZCHECK')),
)
await check('super_admin overwrites an existing location as new', 'deny', () =>
  setDoc(doc(superA.db, 'locations', 'zzcheck'), newLoc(superA, 'ZZCHECK')),
)
// Locations cannot be deleted through rules; clean up with the dev service account.
await adminDb().doc('locations/zzcheck').delete()

console.log('\nItem types and categories')
const audit = (s: Session) => ({
  createdBy: stamp(s),
  createdAt: serverTimestamp(),
  ...updatedBy(s),
})
const kettlebell = (s: Session, extra = {}) => ({
  name: 'Kettlebell',
  code: 'ZZKB',
  trackingMode: 'quantity',
  description: '',
  active: true,
  inUse: false,
  ...audit(s),
  ...extra,
})
const kb = (s: Session) => doc(s.db, 'itemTypes', 'zzkb')
await check('everyone active reads item types (technician)', 'allow', () =>
  getDocs(collection(tech.db, 'itemTypes')),
)
await check('everyone active reads categories (manager)', 'allow', () =>
  getDocs(collection(manager.db, 'categories')),
)
await check('signed-out read of item types', 'deny', () => getDocs(collection(anon, 'itemTypes')))
await check('admin creates an item type', 'deny', () => setDoc(kb(admin), kettlebell(admin)))
await check('super_admin creates a type already marked in use', 'deny', () =>
  setDoc(kb(superA), kettlebell(superA, { inUse: true })),
)
// The "no code change" proof: a brand-new quantity type with its categories, purely as data.
await check('super_admin creates Kettlebell type', 'allow', () =>
  setDoc(kb(superA), kettlebell(superA)),
)
const catIds: string[] = []
for (const [i, name] of ['8 kg', '12 kg', '16 kg'].entries()) {
  const ref = doc(collection(superA.db, 'categories'))
  catIds.push(ref.id)
  await check(`super_admin adds Kettlebell ${name}`, 'allow', () =>
    setDoc(ref, { itemTypeId: 'zzkb', name, sortOrder: i, active: true, ...audit(superA) }),
  )
}
await check('admin adds a category', 'deny', () =>
  setDoc(doc(collection(admin.db, 'categories')), {
    itemTypeId: 'zzkb',
    name: '20 kg',
    sortOrder: 3,
    active: true,
    ...audit(admin),
  }),
)
await check('super_admin adds a category to an individual type (tm)', 'deny', () =>
  setDoc(doc(collection(superA.db, 'categories')), {
    itemTypeId: 'tm',
    name: 'x',
    sortOrder: 0,
    active: true,
    ...audit(superA),
  }),
)
await check('super_admin moves a category to another type', 'deny', () =>
  updateDoc(doc(superA.db, 'categories', catIds[0]), { itemTypeId: 'db', ...updatedBy(superA) }),
)
await check('super_admin switches unused type to individual', 'allow', () =>
  updateDoc(kb(superA), { trackingMode: 'individual', ...updatedBy(superA) }),
)
await check('super_admin switches it back', 'allow', () =>
  updateDoc(kb(superA), { trackingMode: 'quantity', ...updatedBy(superA) }),
)
await check('admin edits type name', 'deny', () =>
  updateDoc(kb(admin), { name: 'x', ...updatedBy(admin) }),
)
await check('admin marks type in use (first stock)', 'allow', () =>
  updateDoc(kb(admin), { inUse: true, ...updatedBy(admin) }),
)
await check('super_admin changes tracking mode of an in-use type', 'deny', () =>
  updateDoc(kb(superA), { trackingMode: 'individual', ...updatedBy(superA) }),
)
await check('super_admin clears inUse', 'deny', () =>
  updateDoc(kb(superA), { inUse: false, ...updatedBy(superA) }),
)
await check('super_admin renames an in-use type', 'allow', () =>
  updateDoc(kb(superA), { name: 'Kettlebells', ...updatedBy(superA) }),
)
await check('super_admin changes a type code', 'deny', () =>
  updateDoc(kb(superA), { code: 'KB2', ...updatedBy(superA) }),
)
await check('super_admin deletes a type', 'deny', () => deleteDoc(kb(superA)))
await check('super_admin deletes a category', 'deny', () =>
  deleteDoc(doc(superA.db, 'categories', catIds[0])),
)
for (const id of catIds) await adminDb().doc(`categories/${id}`).delete()
await adminDb().doc('itemTypes/zzkb').delete()

console.log('\nEquipment (assets)')
const seededAssets = (await adminDb().collection('assets').get()).docs
const b1Asset = seededAssets.find((d) => d.data().locationId === 'b1')!
const b3Asset = seededAssets.find((d) => d.data().locationId === 'b3')!
await check('manager lists assets at own locations', 'allow', () =>
  getDocs(query(collection(manager.db, 'assets'), where('locationId', 'in', ['b1', 'b2']))),
)
await check('manager lists all assets (unconstrained)', 'deny', () =>
  getDocs(collection(manager.db, 'assets')),
)
await check('manager reads asset at b3', 'deny', () =>
  getDoc(doc(manager.db, 'assets', b3Asset.id)),
)
await check('technician lists assets', 'deny', () => getDocs(collection(tech.db, 'assets')))
await check('approver lists all assets', 'allow', async () =>
  getDocs(collection((await as('approver')).db, 'assets')),
)
await check('manager reads history of b1 asset', 'allow', () =>
  getDocs(collection(manager.db, 'assets', b1Asset.id, 'history')),
)
await check('manager reads history of b3 asset', 'deny', () =>
  getDocs(collection(manager.db, 'assets', b3Asset.id, 'history')),
)

// A fresh individual type, not in use yet, so the lock requirement can be tested.
await setDoc(doc(superA.db, 'itemTypes', 'zzind'), {
  name: 'Rules machine',
  code: 'ZZIND',
  trackingMode: 'individual',
  description: '',
  active: true,
  inUse: false,
  ...audit(superA),
})
const asset = (s: Session, extra = {}) => ({
  assetTag: 'PW-ZZIND-0001',
  itemTypeId: 'zzind',
  itemTypeName: 'Rules machine',
  name: 'Rules machine',
  brand: '',
  model: '',
  serialNo: '',
  locationId: 'b1',
  locationName: 'Branch 1',
  status: 'in_use',
  condition: 'New',
  purchaseDate: null,
  purchaseCost: 1000,
  warrantyEndDate: null,
  supplierId: null,
  photos: [],
  notes: '',
  ...audit(s),
  ...extra,
})
// Mirrors services/assets.ts createAsset.
const addAsset = (
  s: Session,
  opts: { lock?: boolean; extra?: object; withCounter?: boolean } = {},
) => {
  const ref = doc(collection(s.db, 'assets'))
  return runTransaction(s.db, async (tx) => {
    const counter = doc(s.db, 'counters', 'assetTag-ZZIND')
    const n = ((await tx.get(counter)).data()?.value ?? 0) + 1
    if (opts.withCounter !== false) tx.set(counter, { value: n })
    tx.set(ref, asset(s, { assetTag: `PW-ZZIND-${String(n).padStart(4, '0')}`, ...opts.extra }))
    tx.set(doc(collection(ref, 'history')), {
      type: 'added',
      at: serverTimestamp(),
      by: stamp(s),
      locationName: 'Branch 1',
    })
    if (opts.lock !== false)
      tx.update(doc(s.db, 'itemTypes', 'zzind'), { inUse: true, ...updatedBy(s) })
  }).then(() => ref.id)
}
await check('admin adds equipment without locking the type', 'deny', () =>
  addAsset(admin, { lock: false }),
)
await check('manager adds equipment', 'deny', () => addAsset(manager))
await check('admin adds equipment at Scrap', 'deny', () =>
  addAsset(admin, { extra: { locationId: 'scrap' } }),
)
await check('admin adds equipment with a tag for another type', 'deny', () =>
  addAsset(admin, { extra: { assetTag: 'PW-TM-9999' } }),
)
await check('admin adds equipment of a quantity type', 'deny', () =>
  addAsset(admin, { extra: { itemTypeId: 'db', assetTag: 'PW-DB-0001' } }),
)
await check('admin adds equipment already scrapped', 'deny', () =>
  addAsset(admin, { extra: { status: 'scrapped' } }),
)
let newId = ''
await check('admin adds equipment (tag + history + lock in one transaction)', 'allow', async () => {
  newId = await addAsset(admin)
})
const a = (s: Session) => doc(s.db, 'assets', newId)
await check('counter skips a number', 'deny', () =>
  setDoc(doc(admin.db, 'counters', 'assetTag-ZZIND'), { value: 5 }),
)
await check('admin edits equipment details', 'allow', () =>
  updateDoc(a(admin), { serialNo: 'SN-9', ...updatedBy(admin) }),
)
await check('admin moves equipment by editing location', 'deny', () =>
  updateDoc(a(admin), { locationId: 'b3', locationName: 'Branch 3', ...updatedBy(admin) }),
)
await check('admin changes the asset tag', 'deny', () =>
  updateDoc(a(admin), { assetTag: 'PW-ZZIND-0099', ...updatedBy(admin) }),
)
await check('admin sets status in storage', 'allow', () =>
  updateDoc(a(admin), { status: 'in_storage', ...updatedBy(admin) }),
)
await check('admin sets status scrapped by editing', 'deny', () =>
  updateDoc(a(admin), { status: 'scrapped', ...updatedBy(admin) }),
)
await check('manager edits equipment', 'deny', () =>
  updateDoc(a(manager), { notes: 'x', ...updatedBy(manager) }),
)
await check('admin deletes equipment', 'deny', () => deleteDoc(a(admin)))
const hist = (await getDocs(collection(admin.db, 'assets', newId, 'history'))).docs[0]
await check('admin edits a history entry', 'deny', () =>
  updateDoc(doc(admin.db, 'assets', newId, 'history', hist.id), { locationName: 'x' }),
)
await check('admin deletes a history entry', 'deny', () =>
  deleteDoc(doc(admin.db, 'assets', newId, 'history', hist.id)),
)
await check('admin adds history with a forged author', 'deny', () =>
  setDoc(doc(collection(admin.db, 'assets', newId, 'history')), {
    type: 'added',
    at: serverTimestamp(),
    by: { ...stamp(admin), name: 'Kasun?' },
    locationName: 'x',
  }),
)
console.log('\nAsset photos')
const photo = (s: Session, data: string) => ({
  data,
  width: 1280,
  height: 960,
  by: stamp(s),
  at: serverTimestamp(),
})
const jpeg = (kb: number) => 'data:image/jpeg;base64,' + 'A'.repeat(Math.floor((kb * 1000 * 4) / 3))
const photos = (s: Session, assetId: string) => collection(s.db, 'assets', assetId, 'photos')
const photoRef = doc(photos(admin, newId))
await check('admin adds a 150 KB photo', 'allow', () => setDoc(photoRef, photo(admin, jpeg(150))))
await check('admin adds a 400 KB photo', 'deny', () =>
  setDoc(doc(photos(admin, newId)), photo(admin, jpeg(400))),
)
await check('admin adds a PNG', 'deny', () =>
  setDoc(doc(photos(admin, newId)), photo(admin, 'data:image/png;base64,AAAA')),
)
await check('manager adds a photo', 'deny', () =>
  setDoc(doc(photos(manager, newId)), photo(manager, jpeg(10))),
)
await check('manager views photos of b1 equipment', 'allow', () => getDocs(photos(manager, newId)))
await check('manager views photos of b3 equipment', 'deny', () =>
  getDocs(photos(manager, b3Asset.id)),
)
await check('admin replaces a photo in place', 'deny', () => updateDoc(photoRef, { width: 1 }))
await check('admin deletes a photo', 'allow', () => deleteDoc(photoRef))

// cleanup
for (const h of (await adminDb().collection(`assets/${newId}/history`).get()).docs)
  await h.ref.delete()
await adminDb().doc(`assets/${newId}`).delete()
await adminDb().doc('counters/assetTag-ZZIND').delete()
await adminDb().doc('itemTypes/zzind').delete()

console.log('\nStock and category history')
await check('manager lists stock at own locations', 'allow', () =>
  getDocs(query(collection(manager.db, 'stock'), where('locationId', 'in', ['b1', 'b2']))),
)
await check('manager lists all stock (unconstrained)', 'deny', () =>
  getDocs(collection(manager.db, 'stock')),
)
await check('technician lists stock', 'deny', () =>
  getDocs(query(collection(tech.db, 'stock'), where('locationId', 'in', ['b1']))),
)
const dbCat = (
  await adminDb().collection('categories').where('itemTypeId', '==', 'db').limit(1).get()
).docs[0]
const catHist = (s: Session) => collection(s.db, 'categories', dbCat.id, 'history')
await check('manager reads category history for own locations', 'allow', () =>
  getDocs(query(catHist(manager), where('locationIds', 'array-contains-any', ['b1', 'b2']))),
)
await check('manager reads category history for b3', 'deny', () =>
  getDocs(query(catHist(manager), where('locationIds', 'array-contains-any', ['b3']))),
)
await check('manager reads all category history (unconstrained)', 'deny', () =>
  getDocs(catHist(manager)),
)
await check('admin reads all category history', 'allow', () => getDocs(catHist(admin)))

// A fresh quantity type + category, not in use yet.
await setDoc(doc(superA.db, 'itemTypes', 'zzq'), {
  name: 'Rules weight',
  code: 'ZZQ',
  trackingMode: 'quantity',
  description: '',
  active: true,
  inUse: false,
  ...audit(superA),
})
const zzCat = doc(collection(superA.db, 'categories'))
await setDoc(zzCat, {
  itemTypeId: 'zzq',
  name: '5 kg',
  sortOrder: 0,
  active: true,
  ...audit(superA),
})
const stockDoc = (s: Session, loc: string, qty: number, extra = {}) => ({
  locationId: loc,
  locationName: loc,
  itemTypeId: 'zzq',
  itemTypeName: 'Rules weight',
  categoryId: zzCat.id,
  categoryName: '5 kg',
  quantity: qty,
  updatedBy: stamp(s),
  updatedAt: serverTimestamp(),
  ...extra,
})
// Mirrors services/stock.ts addStock.
const addStockTx = (
  s: Session,
  loc: string,
  qty: number,
  opts: { lock?: boolean; id?: string; extra?: object; hist?: object } = {},
) =>
  runTransaction(s.db, async (tx) => {
    const ref = doc(s.db, 'stock', opts.id ?? `${loc}_${zzCat.id}`)
    const cur = (await tx.get(ref)).data()?.quantity ?? 0
    tx.set(ref, stockDoc(s, loc, cur + qty, opts.extra))
    tx.set(doc(collection(s.db, 'categories', zzCat.id, 'history')), {
      type: 'added',
      at: serverTimestamp(),
      by: stamp(s),
      locationName: loc,
      locationIds: [loc],
      quantity: qty,
      ...opts.hist,
    })
    if (opts.lock !== false)
      tx.update(doc(s.db, 'itemTypes', 'zzq'), { inUse: true, ...updatedBy(s) })
  })
await check('admin adds stock without locking the type', 'deny', () =>
  addStockTx(admin, 'b1', 5, { lock: false }),
)
await check('manager adds stock', 'deny', () => addStockTx(manager, 'b1', 5))
await check('admin adds stock at Scrap', 'deny', () => addStockTx(admin, 'scrap', 5))
await check('admin adds stock under a mismatched doc id', 'deny', () =>
  addStockTx(admin, 'b1', 5, { id: 'b2_x' }),
)
await check('admin adds stock claiming another type', 'deny', () =>
  addStockTx(admin, 'b1', 5, { extra: { itemTypeId: 'db' } }),
)
await check('admin adds history without locations', 'deny', () =>
  addStockTx(admin, 'b1', 5, { hist: { locationIds: [] } }),
)
await check('admin adds 0 stock', 'deny', () => addStockTx(admin, 'b1', 0))
await check('admin adds 5 stock (stock + history + lock)', 'allow', () =>
  addStockTx(admin, 'b1', 5),
)
await check('admin adds 3 more to existing stock', 'allow', () => addStockTx(admin, 'b1', 3))
const zzStock = (s: Session) => doc(s.db, 'stock', `b1_${zzCat.id}`)
await check('admin lowers stock directly', 'deny', () =>
  updateDoc(zzStock(admin), { quantity: 2, updatedBy: stamp(admin), updatedAt: serverTimestamp() }),
)
await check('admin sets negative stock', 'deny', () =>
  updateDoc(zzStock(admin), {
    quantity: -1,
    updatedBy: stamp(admin),
    updatedAt: serverTimestamp(),
  }),
)
await check('admin deletes stock', 'deny', () => deleteDoc(zzStock(admin)))
const zzHist = (await getDocs(collection(admin.db, 'categories', zzCat.id, 'history'))).docs[0]
await check('admin edits category history', 'deny', () => updateDoc(zzHist.ref, { quantity: 99 }))
await check('admin deletes category history', 'deny', () => deleteDoc(zzHist.ref))
// cleanup
for (const h of (await adminDb().collection(`categories/${zzCat.id}/history`).get()).docs)
  await h.ref.delete()
await adminDb().doc(`stock/b1_${zzCat.id}`).delete()
await adminDb().doc(`categories/${zzCat.id}`).delete()
await adminDb().doc('itemTypes/zzq').delete()

console.log('\nTransfers (forged writes; the happy paths run in npm run test:e2e)')
// Fixture: stock 10 at b1 of a fresh category, written with the admin SDK.
const tCat = 'zz-tcat'
await adminDb()
  .doc(`categories/${tCat}`)
  .set({ itemTypeId: 'db', name: 'Rules', sortOrder: 99, active: true })
await adminDb().doc(`stock/b1_${tCat}`).set({
  locationId: 'b1',
  locationName: 'Branch 1',
  itemTypeId: 'db',
  itemTypeName: 'Dumbbell',
  categoryId: tCat,
  categoryName: 'Rules',
  quantity: 10,
})
const locName = async (id: string) =>
  (await adminDb().doc(`locations/${id}`).get()).data()!.name as string
const [b1Name, b3Name] = [await locName('b1'), await locName('b3')]
const tDoc = (s: Session, qty: number, extra = {}) => ({
  transferNo: 'TRF-2026-9999',
  date: serverTimestamp(),
  fromLocationId: 'b1',
  fromLocationName: b1Name,
  toLocationId: 'b3',
  toLocationName: b3Name,
  locationIds: ['b1', 'b3'],
  itemTypeIds: ['db'],
  assetIds: [],
  stockQty: { [tCat]: qty },
  lines: [{ kind: 'stock', categoryId: tCat, quantity: qty }],
  totalQty: qty,
  reason: '',
  createdBy: stamp(s),
  createdAt: serverTimestamp(),
  status: 'completed',
  ...extra,
})
const stockAfter = (s: Session, loc: string, name: string, qty: number, tid: string) => ({
  locationId: loc,
  locationName: name,
  itemTypeId: 'db',
  itemTypeName: 'Dumbbell',
  categoryId: tCat,
  categoryName: 'Rules',
  quantity: qty,
  lastTransferId: tid,
  updatedBy: stamp(s),
  updatedAt: serverTimestamp(),
})
// One transaction: transfer doc + source/destination stock, with knobs to forge each part.
const rawTransfer = (
  s: Session,
  o: {
    qty?: number
    srcQty?: number
    dstQty?: number
    tExtra?: object
    useOldTransfer?: string
  } = {},
) =>
  runTransaction(s.db, async (tx) => {
    const tRef = doc(collection(s.db, 'transfers'))
    const tid = o.useOldTransfer ?? tRef.id
    const qty = o.qty ?? 4
    if (!o.useOldTransfer) tx.set(tRef, tDoc(s, qty, o.tExtra))
    tx.set(doc(s.db, 'stock', `b1_${tCat}`), stockAfter(s, 'b1', b1Name, o.srcQty ?? 10 - qty, tid))
    tx.set(doc(s.db, 'stock', `b3_${tCat}`), stockAfter(s, 'b3', b3Name, o.dstQty ?? qty, tid))
    return tRef.id
  })
await check('manager creates a transfer', 'deny', () => rawTransfer(manager))
await check('source drops by more than the transfer says', 'deny', () =>
  rawTransfer(admin, { srcQty: 5 }),
)
await check('destination gains more than the transfer says', 'deny', () =>
  rawTransfer(admin, { dstQty: 9 }),
)
await check('transfer takes more than the source holds (negative)', 'deny', () =>
  rawTransfer(admin, { qty: 11, srcQty: -1 }),
)
await check('transfer with a misspelled location name', 'deny', () =>
  rawTransfer(admin, { tExtra: { toLocationName: 'Branch Three' } }),
)
await check('transfer to Scrap without an outcome', 'deny', () =>
  rawTransfer(admin, {
    tExtra: { toLocationId: 'scrap', toLocationName: 'Scrap', locationIds: ['b1', 'scrap'] },
  }),
)
let okId = ''
await check('consistent transfer (sanity check of the knobs)', 'allow', async () => {
  okId = await rawTransfer(admin)
})
await check('moving stock again by re-using an old transfer', 'deny', () =>
  rawTransfer(admin, { useOldTransfer: okId, srcQty: 2, dstQty: 8 }),
)
const okRef = (s: Session) => doc(s.db, 'transfers', okId)
await check('admin edits a transfer', 'deny', () => updateDoc(okRef(admin), { reason: 'changed' }))
await check('admin marks a transfer reversed without a reversal', 'deny', () =>
  updateDoc(okRef(admin), { reversedBy: { id: 'nope', transferNo: 'TRF-2026-0000' } }),
)
await check('admin deletes a transfer', 'deny', () => deleteDoc(okRef(admin)))
await check('manager reads a transfer touching their location', 'allow', () =>
  getDocs(
    query(
      collection(manager.db, 'transfers'),
      where('locationIds', 'array-contains-any', ['b1', 'b2']),
    ),
  ),
)
await check('manager lists all transfers (unconstrained)', 'deny', () =>
  getDocs(collection(manager.db, 'transfers')),
)
const b1Asset2 = seededAssets.find((d) => d.data().locationId === 'b1')!
await check('asset moved by a transfer that does not list it', 'deny', () =>
  runTransaction(admin.db, async (tx) => {
    const tRef = doc(collection(admin.db, 'transfers'))
    tx.set(tRef, tDoc(admin, 4))
    tx.update(doc(admin.db, 'assets', b1Asset2.id), {
      locationId: 'b3',
      locationName: b3Name,
      lastTransferId: tRef.id,
      ...updatedBy(admin),
    })
    tx.set(doc(admin.db, 'stock', `b1_${tCat}`), stockAfter(admin, 'b1', b1Name, 2, tRef.id))
    tx.set(doc(admin.db, 'stock', `b3_${tCat}`), stockAfter(admin, 'b3', b3Name, 8, tRef.id))
  }),
)
// cleanup
await adminDb().doc(`transfers/${okId}`).delete()
for (const l of ['b1', 'b3']) await adminDb().doc(`stock/${l}_${tCat}`).delete()
await adminDb().doc(`categories/${tCat}`).delete()

// ---- error reports (Phase 4 G)
const report = (s: Session, extra = {}) => ({
  message: 'Boom',
  stack: 'at x',
  url: '/x',
  userId: s.uid,
  userEmail: 'manager@pw.test',
  userAgent: 'check',
  version: 'dev',
  createdAt: serverTimestamp(),
  ...extra,
})
const errRef = doc(collection(manager.db, 'errors'))
await check('manager reports own error', 'allow', () => setDoc(errRef, report(manager)))
await check('manager reports error as someone else', 'deny', () =>
  addDoc(collection(manager.db, 'errors'), report(manager, { userId: admin.uid })),
)
await check('manager reports oversized error', 'deny', () =>
  addDoc(collection(manager.db, 'errors'), report(manager, { message: 'x'.repeat(501) })),
)
await check('signed-out reports error', 'deny', () =>
  addDoc(collection(anon, 'errors'), report(manager)),
)
await check('admin reads errors', 'deny', () => getDoc(doc(admin.db, 'errors', errRef.id)))
await check('super_admin reads errors', 'allow', () => getDoc(doc(superA.db, 'errors', errRef.id)))
await check('manager edits error', 'deny', () => updateDoc(errRef, { message: 'x' }))
await check('super_admin clears error', 'allow', () =>
  deleteDoc(doc(superA.db, 'errors', errRef.id)),
)

for (const s of [superA, admin, manager, tech]) await deleteApp(s.app)
console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll rules checks passed')
process.exit(failed ? 1 : 0)
