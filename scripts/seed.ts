// Loads demo data into the DEV Firebase project. Refuses any project id without "dev" in it.
//   1. Firebase console > Project settings > Service accounts > Generate new private key
//   2. Save it as .secrets/service-account.json (gitignored)
//   3. npm run seed
import { readFileSync } from 'node:fs'
import { cert, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import type { Actor, Role } from '../src/shared/types'
import { SCRAP_ID } from '../src/shared/types'

const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS ?? '.secrets/service-account.json'
const key = JSON.parse(readFileSync(keyPath, 'utf8'))
if (!String(key.project_id).includes('dev')) {
  throw new Error(`Refusing to seed "${key.project_id}": demo data only goes into a dev project.`)
}
initializeApp({ credential: cert(key) })
const db = getFirestore()
const auth = getAuth()

export const DEMO_PASSWORD = 'Passw0rd!'
const now = FieldValue.serverTimestamp()
const system: Actor = { id: 'seed', name: 'System', role: 'super_admin' }
const audit = { createdBy: system, createdAt: now, updatedBy: system, updatedAt: now }

const locations = [
  { id: 'ho', name: 'Head Office', code: 'HO', type: 'head_office' },
  { id: 'wh', name: 'Main Warehouse', code: 'WH', type: 'warehouse' },
  { id: 'b1', name: 'Branch 1', code: 'B1', type: 'branch' },
  { id: 'b2', name: 'Branch 2', code: 'B2', type: 'branch' },
  { id: 'b3', name: 'Branch 3', code: 'B3', type: 'branch' },
  { id: SCRAP_ID, name: 'Scrap', code: 'SCRAP', type: 'scrap', system: true },
] as const

const users: {
  email: string
  name: string
  designation: string
  roles: Role[]
  locationIds: string[]
}[] = [
  {
    email: 'super@pw.test',
    name: 'Sanjeewa Silva',
    designation: 'IT Manager',
    roles: ['super_admin'],
    locationIds: [],
  },
  {
    email: 'admin@pw.test',
    name: 'Kasun Fernando',
    designation: 'Operations Executive',
    roles: ['admin'],
    locationIds: [],
  },
  {
    email: 'approver@pw.test',
    name: 'R. Perera',
    designation: 'Finance Manager',
    roles: ['approver'],
    locationIds: [],
  },
  {
    email: 'manager@pw.test',
    name: 'Dilini Jayasinghe',
    designation: 'Branch Manager',
    roles: ['location_manager'],
    locationIds: ['b1', 'b2'],
  },
  {
    email: 'tech@pw.test',
    name: 'Nimal Bandara',
    designation: 'Technician',
    roles: ['technician'],
    locationIds: [],
  },
]

const itemTypes = [
  { id: 'tm', name: 'Treadmill', code: 'TM', trackingMode: 'individual' },
  { id: 'el', name: 'Elliptical', code: 'EL', trackingMode: 'individual' },
  { id: 'bn', name: 'Bench', code: 'BN', trackingMode: 'individual' },
  {
    id: 'db',
    name: 'Dumbbell',
    code: 'DB',
    trackingMode: 'quantity',
    cats: ['2.5 kg', '5 kg', '7.5 kg', '10 kg', '15 kg', '20 kg'],
  },
  {
    id: 'pl',
    name: 'Plate',
    code: 'PL',
    trackingMode: 'quantity',
    cats: ['1.25 kg', '2.5 kg', '5 kg', '10 kg', '20 kg'],
  },
  {
    id: 'mr',
    name: 'Mirror',
    code: 'MR',
    trackingMode: 'quantity',
    cats: ['1.2 m x 2 m', '1.8 m x 2 m'],
  },
] as const

// [typeId, name, brand, model, locationId]
const assets: [string, string, string, string, string][] = [
  ['tm', 'Treadmill', 'Life Fitness', 'T5', 'b1'],
  ['tm', 'Treadmill', 'Life Fitness', 'T5', 'b1'],
  ['tm', 'Treadmill', 'Matrix', 'T50', 'b2'],
  ['tm', 'Treadmill', 'Matrix', 'T50', 'b3'],
  ['el', 'Elliptical', 'Precor', 'EFX 225', 'b1'],
  ['el', 'Elliptical', 'Precor', 'EFX 225', 'b2'],
  ['bn', 'Adjustable bench', 'Hammer Strength', 'MTS', 'b3'],
  ['bn', 'Flat bench', 'Hammer Strength', 'HD Elite', 'wh'],
]

async function main() {
  if ((await db.doc(`locations/${SCRAP_ID}`).get()).exists)
    console.log('Base seed data already present; skipping it.')
  else await seedBase()
  await seedJobs()
  await seedSuppliers()
  await linkDemoSuppliers()
  await seedPlans()
}

/** Demo maintenance plans (Phase 4 D), added once: one due today on one elliptical (the first admin
 * visit creates its job), one for all treadmills due in two weeks. */
async function seedPlans() {
  if (!(await db.collection('maintenancePlans').limit(1).get()).empty) return
  const iso = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(d)
  const today = iso(new Date())
  const el = (await db.collection('assets').where('assetTag', '==', 'PW-EL-0001').get()).docs[0]
  const tech = (await db.collection('users').where('email', '==', 'tech@pw.test').get()).docs[0]
  const base = { supplierId: null, active: true, ...audit }
  await db.collection('maintenancePlans').add({
    ...base,
    task: 'Treadmill belt and deck check',
    itemTypeId: 'tm',
    assetId: null,
    scopeLabel: 'Treadmill',
    every: 3,
    unit: 'months',
    checklist: [
      'Check belt tension and tracking',
      'Lubricate deck',
      'Vacuum under the motor cover',
    ],
    startDate: iso(new Date(Date.now() + 14 * 86_400_000)),
    assignee: { userId: tech.id, name: tech.data().name, company: null },
  })
  if (el)
    await db.collection('maintenancePlans').add({
      ...base,
      task: 'Elliptical service',
      itemTypeId: null,
      assetId: el.id,
      scopeLabel: `PW-EL-0001 ${el.data().name}`,
      every: 6,
      unit: 'months',
      checklist: ['Tighten pedal arms', 'Inspect rails and wheels'],
      startDate: today,
      assignee: null,
    })
  console.log('Seeded 2 maintenance plans.')
}

/** Seeded machines were bought from ABC Fitness Supplies (they are under warranty, for Phase 4 E). */
async function linkDemoSuppliers() {
  const abc = (await db.collection('suppliers').where('name', '==', 'ABC Fitness Supplies').get())
    .docs[0]
  if (!abc) return
  const seeded = await db.collection('assets').where('createdBy.id', '==', 'seed').get()
  const todo = seeded.docs.filter((d) => !d.data().supplierId)
  for (const d of todo) await d.ref.update({ supplierId: abc.id, supplierName: abc.data().name })
  if (todo.length) console.log(`Linked ${todo.length} demo machines to ${abc.data().name}.`)
}

/** Demo suppliers (Phase 3), added once. Bills are uploaded through the app (see README). */
async function seedSuppliers() {
  if (!(await db.collection('suppliers').limit(1).get()).empty) return
  const list = [
    {
      name: 'ABC Fitness Supplies',
      contactPerson: 'Ruwan Silva',
      phone: '0771234567',
      supplies: ['equipment', 'parts'],
    },
    {
      name: 'Fitness Tech Services',
      contactPerson: 'Nimal Perera',
      phone: '0712345678',
      supplies: ['servicing', 'parts'],
    },
    {
      name: 'Lanka Glass & Mirrors',
      contactPerson: 'Sunil Jayasinghe',
      phone: '0112345678',
      supplies: ['equipment'],
    },
  ]
  for (const s of list)
    await db
      .collection('suppliers')
      .add({ email: '', address: '', notes: '', active: true, ...s, ...audit })
  console.log(`Seeded ${list.length} suppliers.`)
}

/** Two demo repair jobs (Phase 2), added once: an urgent out-of-service treadmill assigned to the
 * technician, and a cracked mirror just reported. */
async function seedJobs() {
  if (!(await db.collection('jobs').limit(1).get()).empty) return
  const user = async (email: string): Promise<Actor & { uid: string }> => {
    const d = (await db.collection('users').where('email', '==', email).get()).docs[0]
    return { uid: d.id, id: d.id, name: d.data().name, role: d.data().roles[0] }
  }
  const [mgr, admin, tech] = await Promise.all(
    ['manager@pw.test', 'admin@pw.test', 'tech@pw.test'].map(user),
  )
  const strip = ({ uid: _uid, ...a }: Actor & { uid: string }): Actor => a
  const year = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', year: 'numeric' }).format(
      new Date(),
    ),
  )
  const counterRef = db.doc(`counters/job-${year}`)
  let n = ((await counterRef.get()).data()?.value as number | undefined) ?? 0
  const no = () => `JOB-${year}-${String(++n).padStart(4, '0')}`
  const treadmill = (await db.collection('assets').where('assetTag', '==', 'PW-TM-0001').get())
    .docs[0]
  const mirror = (
    await db
      .collection('stock')
      .where('locationId', '==', 'b2')
      .where('itemTypeId', '==', 'mr')
      .get()
  ).docs.find((d) => d.data().quantity > 0)
  const batch = db.batch()
  const base = {
    workDone: '',
    partsUsed: '',
    cost: null,
    completedAt: null,
    closedBy: null,
    closedAt: null,
    cancelReason: '',
    supplierId: null,
    createdAt: now,
    updatedAt: now,
  }
  if (treadmill) {
    const ref = db.collection('jobs').doc()
    const t = treadmill.data()
    batch.set(ref, {
      ...base,
      jobNo: no(),
      kind: 'asset',
      assetId: treadmill.id,
      categoryId: null,
      quantity: null,
      itemTypeId: t.itemTypeId,
      itemLabel: `${t.assetTag} ${t.name}`,
      locationId: t.locationId,
      locationName: t.locationName,
      problem: 'Belt slips when running above 8 km/h. Burning smell.',
      priority: 'urgent',
      outOfService: true,
      status: 'assigned',
      assignedTo: { userId: tech.uid, name: tech.name, company: 'Fitness Tech Services' },
      assigneeId: tech.uid,
      assignedAt: now,
      logCount: 2,
      createdBy: strip(mgr),
      updatedBy: strip(admin),
    })
    batch.set(ref.collection('log').doc('1'), {
      status: 'reported',
      note: '',
      by: strip(mgr),
      at: now,
    })
    batch.set(ref.collection('log').doc('2'), {
      status: 'assigned',
      note: 'Please check today',
      by: strip(admin),
      at: now,
    })
    batch.update(treadmill.ref, { status: 'under_repair', lastJobId: ref.id })
  }
  if (mirror) {
    const ref = db.collection('jobs').doc()
    const m = mirror.data()
    batch.set(ref, {
      ...base,
      jobNo: no(),
      kind: 'stock',
      assetId: null,
      categoryId: m.categoryId,
      quantity: 1,
      itemTypeId: m.itemTypeId,
      itemLabel: `${m.itemTypeName} ${m.categoryName}`,
      locationId: m.locationId,
      locationName: m.locationName,
      problem: 'Cracked in the corner near the squat rack.',
      priority: 'normal',
      outOfService: false,
      status: 'reported',
      assignedTo: null,
      assigneeId: null,
      assignedAt: null,
      logCount: 1,
      createdBy: strip(mgr),
      updatedBy: strip(mgr),
    })
    batch.set(ref.collection('log').doc('1'), {
      status: 'reported',
      note: '',
      by: strip(mgr),
      at: now,
    })
  }
  batch.set(counterRef, { value: n })
  await batch.commit()
  console.log(`Seeded demo repair jobs; last number JOB-${year}-${String(n).padStart(4, '0')}.`)
}

async function seedBase() {
  const batch = db.batch()
  const locName = Object.fromEntries(locations.map((l) => [l.id, l.name]))

  const managerIds: Record<string, string[]> = {}
  for (const u of users) {
    const { uid } = await auth.createUser({
      email: u.email,
      password: DEMO_PASSWORD,
      displayName: u.name,
    })
    batch.set(db.doc(`users/${uid}`), { ...u, phone: '', active: true, ...audit })
    if (u.roles.includes('location_manager')) {
      for (const l of u.locationIds) (managerIds[l] ??= []).push(uid)
    }
  }

  for (const { id, ...l } of locations) {
    batch.set(db.doc(`locations/${id}`), {
      address: '',
      active: true,
      managerIds: managerIds[id] ?? [],
      ...l,
      ...audit,
    })
  }

  for (const t of itemTypes) {
    const { cats, id: _id, ...rest } = { cats: [] as readonly string[], ...t }
    const inUse = true // every seeded type gets stock or assets below
    batch.set(db.doc(`itemTypes/${t.id}`), {
      ...rest,
      description: '',
      active: true,
      inUse,
      ...audit,
    })
    cats.forEach((name, i) => {
      const catId = `${t.id}-${name.replace(/[^a-z0-9]+/gi, '').toLowerCase()}`
      batch.set(db.doc(`categories/${catId}`), {
        itemTypeId: t.id,
        name,
        sortOrder: i,
        active: true,
        ...audit,
      })
      // Some stock at each branch
      for (const [locId, qty] of [
        ['b1', 10],
        ['b2', 6],
        ['b3', 4],
      ] as const) {
        batch.set(db.doc(`stock/${locId}_${catId}`), {
          locationId: locId,
          locationName: locName[locId],
          itemTypeId: t.id,
          itemTypeName: t.name,
          categoryId: catId,
          categoryName: name,
          quantity: qty,
          updatedBy: system,
          updatedAt: now,
        })
        batch.set(db.collection(`categories/${catId}/history`).doc(), {
          type: 'added',
          at: now,
          by: system,
          locationName: locName[locId],
          locationIds: [locId],
          quantity: qty,
          note: 'Opening stock',
        })
      }
    })
  }

  const tagCounters: Record<string, number> = {}
  for (const [typeId, name, brand, model, locationId] of assets) {
    const t = itemTypes.find((x) => x.id === typeId)!
    const n = (tagCounters[t.code] = (tagCounters[t.code] ?? 0) + 1)
    const ref = db.collection('assets').doc()
    batch.set(ref, {
      assetTag: `PW-${t.code}-${String(n).padStart(4, '0')}`,
      itemTypeId: typeId,
      itemTypeName: t.name,
      name,
      brand,
      model,
      serialNo: `SN-${1000 + n}`,
      locationId,
      locationName: locName[locationId],
      status: 'in_use',
      condition: 'Good',
      purchaseDate: '2025-01-15',
      purchaseCost: 850000,
      warrantyEndDate: '2027-01-15',
      supplierId: null,
      photos: [],
      notes: '',
      ...audit,
    })
    batch.set(ref.collection('history').doc(), {
      type: 'added',
      at: now,
      by: system,
      locationName: locName[locationId],
    })
  }
  for (const [code, value] of Object.entries(tagCounters))
    batch.set(db.doc(`counters/assetTag-${code}`), { value })

  await batch.commit()
  console.log(
    `Seeded. Sign in with any of: ${users.map((u) => u.email).join(', ')} / ${DEMO_PASSWORD}`,
  )
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
