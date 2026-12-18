import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addDoc, collection } from 'firebase/firestore'
import { adminDb, audit, signInAs, wipe } from './helpers'
import { db as appDb } from '@/firebase'
import { created } from '@/lib/audit'
import { createDueJobs, pmJobId } from '@/services/maintenance'
import { addDays, isoDate } from '@/shared/format'
import type { Job } from '@/shared/types'

const db = adminDb()
const LOC = { id: 'zzm1', name: 'E2E Maintenance Branch' }
const ASSET = 'zzm-a1'
let planId = ''
const today = isoDate()

const pmJobs = async () =>
  (await db.collection('jobs').where('maintenance.planId', '==', planId).get()).docs
const denied = (p: Promise<unknown>) => expect(p).rejects.toThrow(/permission|insufficient/i)

beforeAll(async () => {
  await db.doc(`locations/${LOC.id}`).set({
    name: LOC.name,
    code: 'ZZM1',
    type: 'branch',
    address: '',
    managerIds: [],
    active: true,
    ...audit(),
  })
  await db.doc('itemTypes/zzmt').set({
    name: 'E2E Bike',
    code: 'ZZMT',
    trackingMode: 'individual',
    description: '',
    active: true,
    inUse: true,
    ...audit(),
  })
  await db.doc(`assets/${ASSET}`).set({
    assetTag: 'PW-ZZMT-0001',
    itemTypeId: 'zzmt',
    itemTypeName: 'E2E Bike',
    name: 'Bike',
    brand: '',
    model: '',
    serialNo: '',
    locationId: LOC.id,
    locationName: LOC.name,
    status: 'in_use',
    condition: 'Good',
    purchaseDate: null,
    purchaseCost: null,
    warrantyEndDate: null,
    supplierId: null,
    photos: [],
    notes: '',
    ...audit(),
  })
})

afterAll(async () => {
  for (const d of await pmJobs()) {
    for (const n of (
      await db.collection('notifications').where('link', '==', `/jobs/${d.id}`).get()
    ).docs)
      await n.ref.delete()
    await wipe(d.ref.path, ['log'])
  }
  if (planId) await db.doc(`maintenancePlans/${planId}`).delete()
  await wipe(`assets/${ASSET}`, ['history'])
  await db.doc('itemTypes/zzmt').delete()
  await db.doc(`locations/${LOC.id}`).delete()
})

describe('preventive maintenance', () => {
  it('a manager cannot create plans', async () => {
    const m = await signInAs('manager')
    await denied(
      addDoc(collection(appDb, 'maintenancePlans'), {
        task: 'x',
        itemTypeId: 'zzmt',
        assetId: null,
        scopeLabel: 'x',
        every: 1,
        unit: 'months',
        checklist: [],
        startDate: today,
        assignee: null,
        supplierId: null,
        active: true,
        ...created(m),
      }),
    )
  })

  it('creates the due job once, assigned to the plan technician', async () => {
    const admin = await signInAs('admin')
    const techDoc = (await db.collection('users').where('email', '==', 'tech@pw.test').get())
      .docs[0]
    const ref = await addDoc(collection(appDb, 'maintenancePlans'), {
      task: 'Chain and brake check',
      itemTypeId: 'zzmt',
      assetId: null,
      scopeLabel: 'E2E Bike',
      every: 1,
      unit: 'months',
      checklist: ['Lubricate chain', 'Test brakes'],
      startDate: addDays(today, -3),
      assignee: { userId: techDoc.id, name: techDoc.data().name, company: null },
      supplierId: null,
      active: true,
      ...created(admin),
    })
    planId = ref.id

    await createDueJobs(admin, today)
    const jobs = await pmJobs()
    const mine = jobs.filter((d) => d.data().assetId === ASSET)
    expect(mine).toHaveLength(1)
    const j = mine[0].data() as Job
    expect(mine[0].id).toBe(pmJobId(planId, ASSET, addDays(today, -3)))
    expect(j.status).toBe('assigned')
    expect(j.assigneeId).toBe(techDoc.id)
    expect(j.maintenance?.checklist).toEqual(['Lubricate chain', 'Test brakes'])
    expect(j.problem).toMatch(/Preventive maintenance: Chain and brake check/)

    // running again (another admin, another day) creates nothing new while the job is open
    await createDueJobs(admin, addDays(today, 40))
    expect((await pmJobs()).filter((d) => d.data().assetId === ASSET)).toHaveLength(1)
  })

  it('nothing is created before the first due date', async () => {
    const admin = await signInAs('admin')
    await db.doc(`maintenancePlans/${planId}`).update({ startDate: addDays(today, 10) })
    for (const d of await pmJobs()) await wipe(d.ref.path, ['log'])
    await createDueJobs(admin, today)
    expect(await pmJobs()).toHaveLength(0)
  })
})
