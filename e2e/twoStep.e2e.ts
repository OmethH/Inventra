import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { FieldValue } from 'firebase-admin/firestore'
import { adminDb, audit, signInAs, wipe } from './helpers'
import { createTransfer, receiveTransfer, reverseTransfer } from '@/services/transfers'
import { historyText } from '@/shared/format'
import type { Asset, HistoryEntry, Transfer } from '@/shared/types'

const db = adminDb()
const A = { id: 'zzt1', name: 'E2E Sender' }
const B = { id: 'zzt2', name: 'E2E Receiver' } // the demo manager manages this one for the run
const C = { id: 'zzt3', name: 'E2E Elsewhere' } // and not this one
const CAT = 'zzt-c1'
const M1 = 'zzt-a1'
const M2 = 'zzt-a2'
const transfers: string[] = []
let managerUid = ''
let originalLocs: string[] = []
let originalGeneral: FirebaseFirestore.DocumentData | undefined

const qty = async (loc: string) => (await db.doc(`stock/${loc}_${CAT}`).get()).data()?.quantity ?? 0
const asset = async (id: string) => (await db.doc(`assets/${id}`).get()).data() as Asset
const transfer = async (id: string) =>
  ({ id, ...(await db.doc(`transfers/${id}`).get()).data() }) as Transfer & { id: string }
const setTwoStep = (on: boolean) =>
  db.doc('settings/general').set({ twoStepTransfers: on }, { merge: true })

beforeAll(async () => {
  originalGeneral = (await db.doc('settings/general').get()).data()
  for (const l of [A, B, C])
    await db.doc(`locations/${l.id}`).set({
      name: l.name,
      code: l.id.toUpperCase(),
      type: 'branch',
      address: '',
      managerIds: [],
      active: true,
      ...audit(),
    })
  await db.doc('itemTypes/zztq').set({
    name: 'E2E Kettlebell',
    code: 'ZZTQ',
    trackingMode: 'quantity',
    description: '',
    active: true,
    inUse: true,
    ...audit(),
  })
  await db.doc('itemTypes/zztt').set({
    name: 'E2E Bike',
    code: 'ZZTT',
    trackingMode: 'individual',
    description: '',
    active: true,
    inUse: true,
    ...audit(),
  })
  await db
    .doc(`categories/${CAT}`)
    .set({ itemTypeId: 'zztq', name: '16 kg', sortOrder: 0, active: true, ...audit() })
  await db.doc(`stock/${A.id}_${CAT}`).set({
    locationId: A.id,
    locationName: A.name,
    itemTypeId: 'zztq',
    itemTypeName: 'E2E Kettlebell',
    categoryId: CAT,
    categoryName: '16 kg',
    quantity: 10,
    updatedBy: audit().updatedBy,
    updatedAt: new Date(),
  })
  for (const [id, n] of [
    [M1, 1],
    [M2, 2],
  ] as const)
    await db.doc(`assets/${id}`).set({
      assetTag: `PW-ZZTT-000${n}`,
      itemTypeId: 'zztt',
      itemTypeName: 'E2E Bike',
      name: 'Bike',
      brand: '',
      model: '',
      serialNo: '',
      locationId: A.id,
      locationName: A.name,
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
  const m = (await db.collection('users').where('email', '==', 'manager@pw.test').get()).docs[0]
  managerUid = m.id
  originalLocs = m.data().locationIds
  await m.ref.update({ locationIds: FieldValue.arrayUnion(B.id) })
  await setTwoStep(true)
})

afterAll(async () => {
  if (originalGeneral) await db.doc('settings/general').set(originalGeneral)
  else await db.doc('settings/general').delete()
  await db.doc(`users/${managerUid}`).update({ locationIds: originalLocs })
  for (const id of transfers) {
    await db.doc(`transfers/${id}`).delete()
    for (const n of (
      await db.collection('notifications').where('link', '==', `/transfers?open=${id}`).get()
    ).docs)
      await n.ref.delete()
  }
  await wipe(`categories/${CAT}`, ['history'])
  for (const l of [A, B, C]) await db.doc(`stock/${l.id}_${CAT}`).delete()
  for (const a of [M1, M2]) await wipe(`assets/${a}`, ['history'])
  for (const p of [
    'itemTypes/zztq',
    'itemTypes/zztt',
    `locations/${A.id}`,
    `locations/${B.id}`,
    `locations/${C.id}`,
  ])
    await db.doc(p).delete()
})

describe('two-step transfers', () => {
  let tid = ''

  it('sending: stock leaves the source, nothing arrives yet, machines are in transit', async () => {
    const admin = await signInAs('admin')
    const r = await createTransfer(
      {
        from: A,
        to: B,
        assetIds: [M1, M2],
        stock: [{ categoryId: CAT, quantity: 6 }],
        reason: 'e2e two-step',
      },
      admin,
    )
    tid = r.id
    transfers.push(r.id)
    expect((await transfer(tid)).status).toBe('in_transit')
    expect(await qty(A.id)).toBe(4)
    expect(await qty(B.id)).toBe(0)
    const m = await asset(M1)
    expect(m.locationId).toBe(B.id)
    expect(m.transit?.transferNo).toBe(r.transferNo)
  })

  it('an in-transit machine cannot be sent on, and the transfer cannot be reversed yet', async () => {
    const admin = await signInAs('admin')
    await expect(
      createTransfer({ from: B, to: C, assetIds: [M1], stock: [], reason: 'e2e' }, admin),
    ).rejects.toThrow(/in transit/)
    await expect(reverseTransfer(await transfer(tid), admin)).rejects.toThrow(/Receive/)
  })

  it('a manager of another branch cannot receive it', async () => {
    const manager = await signInAs('manager')
    await db.doc(`users/${managerUid}`).update({ locationIds: originalLocs }) // not B for now
    await expect(
      receiveTransfer(
        await transfer(tid),
        { stockQty: { [CAT]: 6 }, assetIds: [M1, M2], note: '' },
        manager,
      ),
    ).rejects.toThrow(/permission|insufficient/i)
    await db.doc(`users/${managerUid}`).update({ locationIds: FieldValue.arrayUnion(B.id) })
  })

  it('the destination manager receives 4 of 6 and one bike: shortfall and missing are recorded', async () => {
    const manager = await signInAs('manager')
    await expect(
      receiveTransfer(
        await transfer(tid),
        { stockQty: { [CAT]: 4 }, assetIds: [M1], note: '' },
        manager,
      ),
    ).rejects.toThrow(/what happened/)
    await receiveTransfer(
      await transfer(tid),
      {
        stockQty: { [CAT]: 4 },
        assetIds: [M1],
        note: 'Two dropped off the van; bike 2 left behind',
      },
      manager,
    )
    const t = await transfer(tid)
    expect(t.status).toBe('completed')
    expect(t.received?.stockQty).toEqual({ [CAT]: 4 })
    expect(await qty(B.id)).toBe(4)
    expect((await asset(M1)).transit ?? null).toBeNull()
    expect((await asset(M1)).status).toBe('in_use')
    expect((await asset(M2)).status).toBe('missing')
    const h = (await db.doc(`categories/${CAT}/history/${tid}`).get()).data() as HistoryEntry
    expect(historyText(h)).toMatch(
      /Transfer TRF-\d{4}-\d{4} received at E2E Receiver: 4 of 6 x E2E Kettlebell 16 kg arrived, adjusted −2\. Note: Two dropped off the van; bike 2 left behind\.$/,
    )
    const a = (await db.doc(`assets/${M2}/history/${tid}`).get()).data() as HistoryEntry
    expect(historyText(a)).toMatch(/not received, marked missing/)
  })

  it('cannot be received twice, and a short transfer is not reversible', async () => {
    const manager = await signInAs('manager')
    await expect(
      receiveTransfer(
        await transfer(tid),
        { stockQty: { [CAT]: 6 }, assetIds: [M1, M2], note: '' },
        manager,
      ),
    ).rejects.toThrow(/already been received/)
    const admin = await signInAs('admin')
    await expect(reverseTransfer(await transfer(tid), admin)).rejects.toThrow(/did not arrive/)
  })

  it('with the setting off, transfers complete at once again', async () => {
    await setTwoStep(false)
    const admin = await signInAs('admin')
    const r = await createTransfer(
      {
        from: A,
        to: B,
        assetIds: [],
        stock: [{ categoryId: CAT, quantity: 1 }],
        reason: 'e2e one-step',
      },
      admin,
    )
    transfers.push(r.id)
    expect((await transfer(r.id)).status).toBe('completed')
    expect(await qty(B.id)).toBe(5)
  })
})
