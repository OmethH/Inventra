import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminDb, audit, signInAs, wipe } from './helpers'
import { createSupplier, emptySupplier } from '@/services/suppliers'
import {
  createBill,
  decideBill,
  findDuplicates,
  readBillFile,
  updateBill,
  type BillInput,
} from '@/services/bills'
import { approveDisposal, rejectDisposal, requestDisposal } from '@/services/disposals'
import { createTransfer, reverseTransfer } from '@/services/transfers'
import { historyText } from '@/shared/format'
import type {
  Actor,
  ApproverStamp,
  Bill,
  DisposalRequest,
  HistoryEntry,
  Transfer,
} from '@/shared/types'

const db = adminDb()
const LOC = { id: 'zza1', name: 'E2E Approvals Branch' }
const A1 = 'zza-a1' // linked to the bill
const A2 = 'zza-a2' // disposed of
const CAT = 'zza-c1'
let supplierId = ''
const billIds: string[] = []
const disposalIds: string[] = []
const transferIds: string[] = []
let admin: Actor

const denied = (p: Promise<unknown>) => expect(p).rejects.toThrow(/permission|insufficient/i)
const asApprover = async (): Promise<ApproverStamp> => {
  const a = await signInAs('approver')
  const p = (await db.doc(`users/${a.id}`).get()).data()!
  return { ...a, role: 'approver', designation: p.designation }
}
const bill = async (id: string) => (await db.doc(`bills/${id}`).get()).data() as Bill
const disposal = async (id: string) => ({
  id,
  ...((await db.doc(`disposals/${id}`).get()).data() as DisposalRequest),
})

beforeAll(async () => {
  await db.doc(`locations/${LOC.id}`).set({
    name: LOC.name,
    code: 'ZZA1',
    type: 'branch',
    address: '',
    managerIds: [],
    active: true,
    ...audit(),
  })
  await db.doc('itemTypes/zzat').set({
    name: 'E2E Rower',
    code: 'ZZAT',
    trackingMode: 'individual',
    description: '',
    active: true,
    inUse: true,
    ...audit(),
  })
  await db.doc('itemTypes/zzaq').set({
    name: 'E2E Plate',
    code: 'ZZAQ',
    trackingMode: 'quantity',
    description: '',
    active: true,
    inUse: true,
    ...audit(),
  })
  await db
    .doc(`categories/${CAT}`)
    .set({ itemTypeId: 'zzaq', name: '20 kg', sortOrder: 0, active: true, ...audit() })
  await db.doc(`stock/${LOC.id}_${CAT}`).set({
    locationId: LOC.id,
    locationName: LOC.name,
    itemTypeId: 'zzaq',
    itemTypeName: 'E2E Plate',
    categoryId: CAT,
    categoryName: '20 kg',
    quantity: 10,
    updatedBy: audit().updatedBy,
    updatedAt: new Date(),
  })
  for (const [id, n] of [
    [A1, 1],
    [A2, 2],
  ] as const)
    await db.doc(`assets/${id}`).set({
      assetTag: `PW-ZZAT-000${n}`,
      itemTypeId: 'zzat',
      itemTypeName: 'E2E Rower',
      name: 'Rower',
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
  const links = [
    ...billIds.map((id) => `/bills/${id}`),
    ...disposalIds.map((id) => `/approvals?disposal=${id}`),
  ]
  for (const l of links)
    for (const d of (await db.collection('notifications').where('link', '==', l).get()).docs)
      await d.ref.delete()
  for (const id of transferIds) {
    for (const d of (
      await db.collection('notifications').where('link', '==', `/transfers?open=${id}`).get()
    ).docs)
      await d.ref.delete()
    await db.doc(`transfers/${id}`).delete()
  }
  for (const id of billIds) await wipe(`bills/${id}`, ['decisions', 'chunks'])
  for (const id of disposalIds) await db.doc(`disposals/${id}`).delete()
  for (const id of [A1, A2]) await wipe(`assets/${id}`, ['history'])
  await wipe(`categories/${CAT}`, ['history'])
  for (const l of [LOC.id, 'scrap']) await db.doc(`stock/${l}_${CAT}`).delete()
  if (supplierId) await db.doc(`suppliers/${supplierId}`).delete()
  for (const p of ['itemTypes/zzat', 'itemTypes/zzaq', `locations/${LOC.id}`])
    await db.doc(p).delete()
})

describe('bills', () => {
  let id = ''
  let input: BillInput
  // ~2.1 MB "PDF": stored as 3 chunks
  const bytes = new Uint8Array(2_100_000).map((_, i) => (i * 31) % 251)
  const file = new File([bytes], 'invoice.pdf', { type: 'application/pdf' })

  it('admin adds a supplier and uploads a bill with linked items; the file round-trips', async () => {
    admin = await signInAs('admin')
    supplierId = await createSupplier(
      { ...emptySupplier(), name: 'E2E Fitness Supplies', supplies: ['equipment'] },
      admin,
    )
    input = {
      supplier: { id: supplierId, name: 'E2E Fitness Supplies' },
      supplierBillNo: 'INV-777',
      billDate: '2026-12-15',
      amount: 1250000,
      narration: 'Rower and plates',
      linkedAssetIds: [A1],
      linkedStockLines: [
        {
          categoryId: CAT,
          locationId: LOC.id,
          quantity: 4,
          label: 'E2E Plate 20 kg',
          locationName: LOC.name,
        },
      ],
    }
    const r = await createBill(input, file, admin)
    id = r.id
    billIds.push(id)
    expect(r.billNo).toMatch(/^BILL-\d{4}-\d{4,}$/)
    const b = await bill(id)
    expect([b.status, b.file?.chunks, b.stockKeys]).toEqual([
      'pending_approval',
      3,
      { [`${CAT}_${LOC.id}`]: 4 },
    ])
    expect(await findDuplicates(supplierId, ' INV-777 ')).toEqual([r.billNo])
    const back = new Uint8Array(await (await readBillFile(id, b.file!)).arrayBuffer())
    expect(back.length).toBe(bytes.length)
    expect(back.every((v, i) => v === bytes[i])).toBe(true)
  })

  it('a non-approver cannot approve, even calling the service directly', async () => {
    const p = (await db.doc(`users/${admin.id}`).get()).data()!
    await denied(
      decideBill(id, 'approved', '', { ...admin, role: 'approver', designation: p.designation }),
    )
    await denied(decideBill(id, 'approved', '', { ...admin, designation: p.designation }))
    expect((await bill(id)).status).toBe('pending_approval')
  })

  it('approver rejects with a reason; the uploader fixes and resubmits; history of decisions is kept', async () => {
    const ap = await asApprover()
    await expect(decideBill(id, 'rejected', ' ', ap)).rejects.toThrow(/reason/)
    // a typed (forged) name is refused
    await denied(decideBill(id, 'rejected', 'Wrong amount', { ...ap, name: 'Someone Else' }))
    await decideBill(id, 'rejected', 'Wrong amount', ap)
    expect((await bill(id)).rejection?.reason).toBe('Wrong amount')
    admin = await signInAs('admin')
    await updateBill({ id, ...(await bill(id)) }, { ...input, amount: 1200000 }, undefined, admin)
    const b = await bill(id)
    expect([b.status, b.rejection, b.amount]).toEqual(['pending_approval', null, 1200000])
    expect((await db.collection(`bills/${id}/decisions`).get()).size).toBe(1)
  })

  it('approver approves: real name and designation on the bill and in item history; then it is locked', async () => {
    const ap = await asApprover()
    await decideBill(id, 'approved', 'OK to pay', ap)
    const b = await bill(id)
    expect(b.approval?.by).toMatchObject({ name: 'R. Perera', designation: 'Finance Manager' })
    const h = (await db.doc(`assets/${A1}/history/${id}`).get()).data() as HistoryEntry
    expect(historyText(h)).toMatch(
      /Purchased from E2E Fitness Supplies\. Bill BILL-\d{4}-\d+ approved by R\. Perera \(Finance Manager\)$/,
    )
    const ch = (
      await db.doc(`categories/${CAT}/history/${id}_${LOC.id}`).get()
    ).data() as HistoryEntry
    expect(historyText(ch)).toMatch(/4 x E2E Plate 20 kg at E2E Approvals Branch purchased from/)
    admin = await signInAs('admin')
    await expect(updateBill({ id, ...b }, input, undefined, admin)).rejects.toThrow(
      /no longer|permission/i,
    )
    expect((await db.collection(`bills/${id}/decisions`).get()).size).toBe(2)
  })
})

describe('disposals', () => {
  it('moving to Scrap needs approval; an admin cannot approve; rejection changes nothing', async () => {
    admin = await signInAs('admin')
    const did = await requestDisposal(
      {
        from: LOC,
        stock: { categoryId: CAT, quantity: 3, label: 'E2E Plate 20 kg', itemTypeId: 'zzaq' },
        outcome: 'scrapped',
        reason: 'Cracked',
      },
      admin,
    )
    disposalIds.push(did)
    const p = (await db.doc(`users/${admin.id}`).get()).data()!
    await denied(
      approveDisposal(await disposal(did), '', {
        ...admin,
        role: 'approver',
        designation: p.designation,
      }),
    )
    const ap = await asApprover()
    await rejectDisposal(await disposal(did), 'Can be repaired', ap)
    const d = await disposal(did)
    expect([d.status, d.decision?.note, d.decision?.by.designation, d.transferId]).toEqual([
      'rejected',
      'Can be repaired',
      'Finance Manager',
      null,
    ])
    expect((await db.doc(`stock/${LOC.id}_${CAT}`).get()).data()?.quantity).toBe(10)
  })

  it('approval moves the asset to Scrap with its outcome in one go; a reversal brings it back', async () => {
    admin = await signInAs('admin')
    const did = await requestDisposal(
      {
        from: LOC,
        asset: { id: A2, label: 'PW-ZZAT-0002 Rower', itemTypeId: 'zzat' },
        outcome: 'sold',
        buyer: 'Gym Bros Ltd',
        amount: 25000,
        reason: 'Replaced',
      },
      admin,
    )
    disposalIds.push(did)
    await expect(
      requestDisposal(
        {
          from: LOC,
          asset: { id: A2, label: 'x', itemTypeId: 'zzat' },
          outcome: 'scrapped',
          reason: 'again',
        },
        admin,
      ),
    ).rejects.toThrow(/already pending/)
    expect((await db.doc(`assets/${A2}`).get()).data()?.locationId).toBe(LOC.id)

    const ap = await asApprover()
    const t = await approveDisposal(await disposal(did), 'Approved', ap)
    transferIds.push(t.id)
    const a = (await db.doc(`assets/${A2}`).get()).data()!
    expect([a.locationId, a.status, a.disposal]).toEqual([
      'scrap',
      'sold',
      { outcome: 'sold', buyer: 'Gym Bros Ltd', amount: 25000 },
    ])
    const d = await disposal(did)
    expect([d.status, d.transferNo]).toEqual(['approved', t.transferNo])
    const tr = (await db.doc(`transfers/${t.id}`).get()).data() as Transfer & { disposalId: string }
    expect([tr.toLocationId, tr.disposalId, tr.createdBy.name]).toEqual(['scrap', did, 'R. Perera'])
    // approving again is impossible
    await expect(approveDisposal(d, '', ap)).rejects.toThrow(/no longer pending/)

    admin = await signInAs('admin')
    const r = await reverseTransfer({ id: t.id, ...tr }, admin)
    transferIds.push(r.id)
    const back = (await db.doc(`assets/${A2}`).get()).data()!
    expect([back.locationId, back.status]).toEqual([LOC.id, 'in_use'])
    // an admin still cannot move it to Scrap directly
    await expect(
      createTransfer(
        {
          from: LOC,
          to: { id: 'scrap', name: 'Scrap' },
          assetIds: [A2],
          stock: [],
          reason: 'x',
          disposal: { outcome: 'scrapped' },
        },
        admin,
      ),
    ).rejects.toThrow(/approval/)
  })
})
