import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminDb, audit, signInAs, wipe } from './helpers'
import { createTransfer, reverseTransfer, type TransferInput } from '@/services/transfers'
import { historyText, transferLineText } from '@/shared/format'
import type { Actor, Asset, HistoryEntry, Transfer } from '@/shared/types'

// Isolated fixtures so the test never touches seeded data.
const L1 = { id: 'zze1', name: 'E2E Branch A' }
const L2 = { id: 'zze2', name: 'E2E Branch B' }
const SCRAP = { id: 'scrap', name: 'Scrap' }
const CATS = Array.from({ length: 8 }, (_, i) => `zze-cat${i}`)
const ASSETS = ['zze-a1', 'zze-a2', 'zze-a3', 'zze-a4']
let by: Actor
const db = adminDb()
const madeTransfers: string[] = []

const stockQty = async (loc: string, cat: string) =>
  (await db.doc(`stock/${loc}_${cat}`).get()).data()?.quantity ?? 0
const asset = async (id: string) => (await db.doc(`assets/${id}`).get()).data() as Asset
const transfer = async (id: string) => ({
  id,
  ...((await db.doc(`transfers/${id}`).get()).data() as Transfer),
})
const history = async (path: string) =>
  (await db.collection(`${path}/history`).orderBy('at').get()).docs.map(
    (d) => d.data() as HistoryEntry,
  )
const move = async (input: Partial<TransferInput>) => {
  const r = await createTransfer(
    { from: L1, to: L2, assetIds: [], stock: [], reason: 'e2e', ...input },
    by,
  )
  madeTransfers.push(r.id)
  return r
}

beforeAll(async () => {
  by = await signInAs('admin')
  for (const l of [L1, L2])
    await db.doc(`locations/${l.id}`).set({
      name: l.name,
      code: l.id.toUpperCase(),
      type: 'branch',
      address: '',
      managerIds: [],
      active: true,
      ...audit(),
    })
  await db.doc('itemTypes/zzet').set({
    name: 'E2E Plate',
    code: 'ZZET',
    trackingMode: 'quantity',
    description: '',
    active: true,
    inUse: true,
    ...audit(),
  })
  await db.doc('itemTypes/zzei').set({
    name: 'E2E Bike',
    code: 'ZZEI',
    trackingMode: 'individual',
    description: '',
    active: true,
    inUse: true,
    ...audit(),
  })
  for (const [i, c] of CATS.entries()) {
    await db
      .doc(`categories/${c}`)
      .set({ itemTypeId: 'zzet', name: `${i + 1} kg`, sortOrder: i, active: true, ...audit() })
    await db.doc(`stock/${L1.id}_${c}`).set({
      locationId: L1.id,
      locationName: L1.name,
      itemTypeId: 'zzet',
      itemTypeName: 'E2E Plate',
      categoryId: c,
      categoryName: `${i + 1} kg`,
      quantity: 10,
      updatedAt: new Date(),
    })
  }
  for (const [i, id] of ASSETS.entries())
    await db.doc(`assets/${id}`).set({
      assetTag: `PW-ZZEI-000${i + 1}`,
      itemTypeId: 'zzei',
      itemTypeName: 'E2E Bike',
      name: 'Bike',
      brand: '',
      model: '',
      serialNo: '',
      locationId: L1.id,
      locationName: L1.name,
      status: i === 3 ? 'in_storage' : 'in_use',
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
  for (const id of madeTransfers) await db.doc(`transfers/${id}`).delete()
  for (const id of ASSETS) await wipe(`assets/${id}`, ['history'])
  for (const c of CATS) {
    await wipe(`categories/${c}`, ['history'])
    for (const l of [L1.id, L2.id, 'scrap']) await db.doc(`stock/${l}_${c}`).delete()
  }
  for (const p of ['itemTypes/zzet', 'itemTypes/zzei', `locations/${L1.id}`, `locations/${L2.id}`])
    await db.doc(p).delete()
})

describe('transfers (live rules, real service code)', () => {
  it('moves one asset and shows it in all four views', async () => {
    const { id, transferNo } = await move({ assetIds: ['zze-a1'] })
    expect(transferNo).toMatch(/^TRF-\d{4}-\d{4,}$/)
    expect((await asset('zze-a1')).locationId).toBe(L2.id)

    const t = await transfer(id)
    // 1. asset history
    const h = (await history('assets/zze-a1')).at(-1)!
    expect(historyText(h)).toMatch(
      new RegExp(`Transferred from ${L1.name} to ${L2.name} by ${by.name}\\. Ref ${transferNo}$`),
    )
    // 2 + 3. source "Transfers out" and destination "Transfers in" (same doc, queried by location)
    const touching = async (loc: string) =>
      (await db.collection('transfers').where('locationIds', 'array-contains', loc).get()).docs.map(
        (d) => d.id,
      )
    expect(await touching(L1.id)).toContain(id)
    expect(await touching(L2.id)).toContain(id)
    expect(transferLineText(t, t.lines[0], 'out')).toMatch(
      /: 1 x E2E Bike PW-ZZEI-0001 sent to E2E Branch B$/,
    )
    expect(transferLineText(t, t.lines[0], 'in')).toMatch(
      /: 1 x E2E Bike PW-ZZEI-0001 received from E2E Branch A$/,
    )
    // 4. global Transfers page reads the same collection
    expect((await db.doc(`transfers/${id}`).get()).exists).toBe(true)
  })

  it('moves several assets and stock lines in one bulk transfer', async () => {
    const stock = CATS.map((categoryId) => ({ categoryId, quantity: 4 }))
    const { id } = await move({ assetIds: ['zze-a2', 'zze-a4'], stock })
    for (const c of CATS) {
      expect(await stockQty(L1.id, c)).toBe(6)
      expect(await stockQty(L2.id, c)).toBe(4)
    }
    expect((await asset('zze-a4')).status).toBe('in_storage') // status kept on a normal move
    const t = await transfer(id)
    expect(t.lines).toHaveLength(10)
    expect(t.totalQty).toBe(2 + 8 * 4)
    const ch = (await history(`categories/${CATS[0]}`)).at(-1)!
    expect(historyText(ch)).toMatch(
      /: 4 x E2E Plate 1 kg moved from E2E Branch A to E2E Branch B by .+\. Ref TRF-/,
    )
    expect(ch.locationIds).toEqual([L1.id, L2.id])
  })

  it('moves stock into a row that has been through a stock check', async () => {
    await db.doc(`stock/${L2.id}_${CATS[0]}`).update({ lastCheckId: 'zze-check' })
    await move({ stock: [{ categoryId: CATS[0], quantity: 1 }] })
    expect(await stockQty(L2.id, CATS[0])).toBe(5)
    expect((await db.doc(`stock/${L2.id}_${CATS[0]}`).get()).data()!.lastCheckId).toBe('zze-check')
    await move({ from: L2, to: L1, stock: [{ categoryId: CATS[0], quantity: 1 }] })
  })

  it('rejects insufficient stock and changes nothing', async () => {
    const before = (
      await db.collection('transfers').where('locationIds', 'array-contains', L1.id).get()
    ).size
    await expect(
      move({ assetIds: ['zze-a3'], stock: [{ categoryId: CATS[1], quantity: 7 }] }),
    ).rejects.toThrow(/Only 6/)
    expect(await stockQty(L1.id, CATS[1])).toBe(6)
    expect((await asset('zze-a3')).locationId).toBe(L1.id) // the asset line did not move either
    expect(
      (await db.collection('transfers').where('locationIds', 'array-contains', L1.id).get()).size,
    ).toBe(before)
  })

  it('never oversells when two transfers race for the same stock', async () => {
    // 6 left; each transfer wants 4, so only one may succeed.
    const results = await Promise.allSettled([
      move({ stock: [{ categoryId: CATS[2], quantity: 4 }] }),
      move({ stock: [{ categoryId: CATS[2], quantity: 4 }] }),
    ])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(await stockQty(L1.id, CATS[2])).toBe(2)
    expect(await stockQty(L2.id, CATS[2])).toBe(8)
  })

  it('reverses a transfer, links both, and refuses a second reversal', async () => {
    const [firstId] = madeTransfers
    const original = await transfer(firstId)
    const r = await reverseTransfer(original, by)
    madeTransfers.push(r.id)
    expect((await asset('zze-a1')).locationId).toBe(L1.id)
    expect((await transfer(firstId)).reversedBy).toEqual({ id: r.id, transferNo: r.transferNo })
    expect((await transfer(r.id)).reversalOf).toEqual({
      id: firstId,
      transferNo: original.transferNo,
    })
    await expect(reverseTransfer(await transfer(firstId), by)).rejects.toThrow(
      /already been reversed/,
    )
    await expect(reverseTransfer(await transfer(r.id), by)).rejects.toThrow(
      /cannot itself be reversed/,
    )
  })

  it('refuses a direct move to Scrap: it needs an approved disposal (Phase 3)', async () => {
    const sold = { outcome: 'sold' as const, buyer: 'Gym Bros Ltd', amount: 25000 }
    await expect(move({ to: SCRAP, assetIds: ['zze-a3'], disposal: sold })).rejects.toThrow(
      /approval/,
    )
    // bypassing the app's check with a made-up request id: the rules refuse it
    await expect(
      move({ to: SCRAP, assetIds: ['zze-a3'], disposal: sold, disposalId: 'not-a-request' }),
    ).rejects.toThrow(/permission|insufficient/i)
    expect((await asset('zze-a3')).locationId).toBe(L1.id)
  })
})
