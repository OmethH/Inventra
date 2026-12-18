import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { collection, doc, getDoc, getDocs, limit, orderBy, query, where } from 'firebase/firestore'
import { FieldValue } from 'firebase-admin/firestore'
import { adminDb, audit, signInAs, wipe } from './helpers'
import { db as appDb } from '@/firebase'
import { moveJob, reportJob } from '@/services/jobs'
import { myAudience } from '@/services/notify'
import { historyText } from '@/shared/format'
import type { Actor, HistoryEntry, Job } from '@/shared/types'

const db = adminDb()
const LOC = { id: 'zzj1', name: 'E2E Repairs Branch' }
const ASSET = 'zzj-a1'
const OTHER = { id: 'zzj2', name: 'E2E Other Branch' } // the demo manager does not manage it
const ASSET2 = 'zzj-a2'
const CAT = 'zzj-c1'
const jobIds: string[] = []
let managerUid = ''
let originalLocs: string[] = []

const job = async (id: string) => (await db.doc(`jobs/${id}`).get()).data() as Job
const assetStatus = async () => (await db.doc(`assets/${ASSET}`).get()).data()?.status
const denied = (p: Promise<unknown>) => expect(p).rejects.toThrow(/permission|insufficient/i)

beforeAll(async () => {
  await db.doc(`locations/${LOC.id}`).set({
    name: LOC.name,
    code: 'ZZJ1',
    type: 'branch',
    address: '',
    managerIds: [],
    active: true,
    ...audit(),
  })
  await db.doc('itemTypes/zzjt').set({
    name: 'E2E Treadmill',
    code: 'ZZJT',
    trackingMode: 'individual',
    description: '',
    active: true,
    inUse: true,
    ...audit(),
  })
  await db.doc('itemTypes/zzjq').set({
    name: 'E2E Mirror',
    code: 'ZZJQ',
    trackingMode: 'quantity',
    description: '',
    active: true,
    inUse: true,
    ...audit(),
  })
  await db
    .doc(`categories/${CAT}`)
    .set({ itemTypeId: 'zzjq', name: '6x4 ft', sortOrder: 0, active: true, ...audit() })
  await db.doc(`stock/${LOC.id}_${CAT}`).set({
    locationId: LOC.id,
    locationName: LOC.name,
    itemTypeId: 'zzjq',
    itemTypeName: 'E2E Mirror',
    categoryId: CAT,
    categoryName: '6x4 ft',
    quantity: 5,
    updatedBy: audit().updatedBy,
    updatedAt: new Date(),
  })
  await db.doc(`assets/${ASSET}`).set({
    assetTag: 'PW-ZZJT-0001',
    itemTypeId: 'zzjt',
    itemTypeName: 'E2E Treadmill',
    name: 'Treadmill',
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
  await db.doc(`locations/${OTHER.id}`).set({
    name: OTHER.name,
    code: 'ZZJ2',
    type: 'branch',
    address: '',
    managerIds: [],
    active: true,
    ...audit(),
  })
  const a1 = (await db.doc(`assets/${ASSET}`).get()).data()!
  await db.doc(`assets/${ASSET2}`).set({
    ...a1,
    assetTag: 'PW-ZZJT-0002',
    locationId: OTHER.id,
    locationName: OTHER.name,
  })
  // Make the demo manager a manager of the fixture branch for this run.
  const m = (await db.collection('users').where('email', '==', 'manager@pw.test').get()).docs[0]
  managerUid = m.id
  originalLocs = m.data().locationIds
  await m.ref.update({ locationIds: FieldValue.arrayUnion(LOC.id) })
})

afterAll(async () => {
  await db.doc(`users/${managerUid}`).update({ locationIds: originalLocs })
  for (const id of jobIds) {
    for (const d of (await db.collection('notifications').where('link', '==', `/jobs/${id}`).get())
      .docs)
      await d.ref.delete()
    await wipe(`jobs/${id}`, ['log', 'photos'])
  }
  await wipe(`assets/${ASSET}`, ['history'])
  await wipe(`assets/${ASSET2}`, ['history'])
  await wipe(`categories/${CAT}`, ['history'])
  await wipe(`stock/${LOC.id}_${CAT}`)
  for (const p of [
    'itemTypes/zzjt',
    'itemTypes/zzjq',
    `locations/${LOC.id}`,
    `locations/${OTHER.id}`,
  ])
    await db.doc(p).delete()
})

describe('repair job flow', () => {
  let id = ''
  let manager: Actor, admin: Actor, tech: Actor

  it('manager reports an out-of-service fault; the asset goes under repair', async () => {
    manager = await signInAs('manager')
    const r = await reportJob(
      {
        location: LOC,
        itemTypeId: 'zzjt',
        itemLabel: 'PW-ZZJT-0001 Treadmill',
        asset: { id: ASSET },
        problem: 'Belt slipping',
        priority: 'urgent',
        outOfService: true,
      },
      manager,
    )
    id = r.id
    jobIds.push(id)
    expect(r.jobNo).toMatch(/^JOB-\d{4}-\d{4,}$/)
    expect((await job(id)).status).toBe('reported')
    expect(await assetStatus()).toBe('under_repair')
    const n = await db.collection('notifications').where('link', '==', `/jobs/${id}`).get()
    expect(n.docs.map((d) => [d.data().event, d.data().audience])).toEqual([
      ['job_reported', ['admin', 'super_admin']],
    ])
  })

  it('rejects moves the role or the status does not allow', async () => {
    const vendor = { userId: null, name: 'X', company: null }
    await denied(moveJob(id, 'reported', 'assigned', { assignedTo: vendor }, manager))
    admin = await signInAs('admin')
    await denied(moveJob(id, 'reported', 'completed', { workDone: 'x' }, admin))
    await denied(moveJob(id, 'reported', 'closed', {}, admin))
  })

  it('admin assigns a technician; only that technician (or an admin) works it', async () => {
    const t = (await db.collection('users').where('email', '==', 'tech@pw.test').get()).docs[0]
    await moveJob(
      id,
      'reported',
      'assigned',
      { assignedTo: { userId: t.id, name: t.data().name, company: 'Fitness Tech Services' } },
      admin,
    )
    tech = await signInAs('tech')
    await moveJob(id, 'assigned', 'in_progress', { note: 'On site' }, tech)
    await moveJob(id, 'in_progress', 'waiting_for_parts', { partsUsed: 'Belt (ordered)' }, tech)
    await moveJob(id, 'waiting_for_parts', 'in_progress', {}, tech)
    await denied(moveJob(id, 'in_progress', 'closed', {}, tech))
    await moveJob(
      id,
      'in_progress',
      'completed',
      { workDone: 'Belt replaced', partsUsed: 'Belt', cost: 18500 },
      tech,
    )
    await denied(moveJob(id, 'completed', 'closed', {}, tech))
    // the technician sees the assignment in the bell
    const mine = await getDocs(
      query(
        collection(appDb, 'notifications'),
        where('audience', 'array-contains-any', myAudience(tech.id, ['technician'], [])),
        orderBy('createdAt', 'desc'),
        limit(20),
      ),
    )
    expect(
      mine.docs.some((d) => d.data().event === 'job_assigned' && d.data().link === `/jobs/${id}`),
    ).toBe(true)
  })

  it('manager closes; history gets the repair line and the asset is back in use', async () => {
    manager = await signInAs('manager')
    await moveJob(id, 'completed', 'closed', {}, manager)
    const j = await job(id)
    expect(j.status).toBe('closed')
    expect(j.logCount).toBe(7)
    expect(await assetStatus()).toBe('in_use')
    const h = (await db.doc(`assets/${ASSET}/history/${id}`).get()).data() as HistoryEntry
    expect(historyText(h)).toMatch(
      /: Repaired by .+ \(Fitness Tech Services\)\. Belt replaced\. Cost LKR 18,500\. Ref JOB-/,
    )
    const log = await db.collection(`jobs/${id}/log`).get()
    expect(log.docs.map((d) => d.data().status).sort()).toEqual(
      [
        'assigned',
        'closed',
        'completed',
        'in_progress',
        'in_progress',
        'reported',
        'waiting_for_parts',
      ].sort(),
    )
    await denied(moveJob(id, 'closed', 'in_progress', {}, manager))
  })

  it('stock fault: visible to the manager, not to an unassigned technician; admin cancels', async () => {
    const r = await reportJob(
      {
        location: LOC,
        itemTypeId: 'zzjq',
        itemLabel: 'E2E Mirror 6x4 ft',
        stock: { categoryId: CAT, quantity: 2 },
        problem: 'Cracked',
        priority: 'normal',
        outOfService: false,
      },
      manager,
    )
    jobIds.push(r.id)
    await denied(
      reportJob(
        {
          location: LOC,
          itemTypeId: 'zzjq',
          itemLabel: 'x',
          stock: { categoryId: CAT, quantity: 99 },
          problem: 'Too many',
          priority: 'low',
          outOfService: false,
        },
        manager,
      ).catch((e) => {
        throw new Error(/Only 5/.test(e.message) ? 'permission (client check)' : e.message)
      }),
    )
    tech = await signInAs('tech')
    await denied(getDoc(doc(appDb, 'jobs', r.id)))
    admin = await signInAs('admin')
    await denied(
      moveJob(r.id, 'reported', 'cancelled', { cancelReason: '' }, admin).catch((e) => {
        throw new Error(/reason/.test(e.message) ? 'permission (client check)' : e.message)
      }),
    )
    await moveJob(r.id, 'reported', 'cancelled', { cancelReason: 'Duplicate report' }, admin)
    const j = await job(r.id)
    expect([j.status, j.cancelReason, !!j.closedAt]).toEqual([
      'cancelled',
      'Duplicate report',
      true,
    ])
  })

  it('visibility: managers see only their branches, approvers see all', async () => {
    admin = await signInAs('admin')
    const r = await reportJob(
      {
        location: OTHER,
        itemTypeId: 'zzjt',
        itemLabel: 'PW-ZZJT-0002 Treadmill',
        asset: { id: ASSET2 },
        problem: 'Noisy',
        priority: 'low',
        outOfService: false,
      },
      admin,
    )
    jobIds.push(r.id)
    manager = await signInAs('manager')
    await denied(getDoc(doc(appDb, 'jobs', r.id)))
    await denied(getDocs(query(collection(appDb, 'jobs'), where('locationId', '==', OTHER.id))))
    // the bell query of a manager never returns the other branch's notification
    const bell = await getDocs(
      query(
        collection(appDb, 'notifications'),
        where(
          'audience',
          'array-contains-any',
          myAudience(manager.id, ['location_manager'], [...originalLocs, LOC.id]),
        ),
        orderBy('createdAt', 'desc'),
        limit(30),
      ),
    )
    expect(bell.docs.some((d) => d.data().link === `/jobs/${r.id}`)).toBe(false)
    await signInAs('approver')
    expect((await getDoc(doc(appDb, 'jobs', r.id))).data()?.jobNo).toBe(r.jobNo)
    await denied(moveJob(r.id, 'reported', 'cancelled', { cancelReason: 'x' }, admin))
  })
})
