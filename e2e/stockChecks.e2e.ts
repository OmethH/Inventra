import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { doc, updateDoc } from 'firebase/firestore'
import { FieldValue } from 'firebase-admin/firestore'
import { adminDb, audit, signInAs, wipe } from './helpers'
import { db as appDb } from '@/firebase'
import { updated } from '@/lib/audit'
import { addStock } from '@/services/stock'
import {
  confirmCheck,
  saveCounts,
  startCheck,
  submitCheck,
  type StockCheckRow,
} from '@/services/stockChecks'
import { createTransfer } from '@/services/transfers'
import { historyText } from '@/shared/format'
import type { Asset, HistoryEntry, StockCheck } from '@/shared/types'

const db = adminDb()
const L1 = { id: 'zzs1', name: 'E2E Count Branch' }
const L2 = { id: 'zzs2', name: 'E2E Count Other' }
const C1 = 'zzs-c1'
const C2 = 'zzs-c2'
const C3 = 'zzs-c3' // not at the branch when the check starts
const A1 = 'zzs-a1'
const A2 = 'zzs-a2'
let checkId = ''
let managerUid = ''
let originalLocs: string[] = []
const transfers: string[] = []

const qty = async (loc: string, cat: string) =>
  (await db.doc(`stock/${loc}_${cat}`).get()).data()?.quantity ?? 0
const check = async () =>
  ({ id: checkId, ...(await db.doc(`stockChecks/${checkId}`).get()).data() }) as StockCheckRow
const denied = (p: Promise<unknown>) => expect(p).rejects.toThrow(/permission|insufficient/i)

beforeAll(async () => {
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
  await db.doc('itemTypes/zzsq').set({
    name: 'E2E Plate',
    code: 'ZZSQ',
    trackingMode: 'quantity',
    description: '',
    active: true,
    inUse: true,
    ...audit(),
  })
  await db.doc('itemTypes/zzst').set({
    name: 'E2E Rower',
    code: 'ZZST',
    trackingMode: 'individual',
    description: '',
    active: true,
    inUse: true,
    ...audit(),
  })
  for (const [c, name] of [
    [C1, '10 kg'],
    [C2, '20 kg'],
    [C3, '25 kg'],
  ])
    await db
      .doc(`categories/${c}`)
      .set({ itemTypeId: 'zzsq', name, sortOrder: 0, active: true, ...audit() })
  for (const [c, n] of [
    [C1, 20],
    [C2, 8],
  ] as const)
    await db.doc(`stock/${L1.id}_${c}`).set({
      locationId: L1.id,
      locationName: L1.name,
      itemTypeId: 'zzsq',
      itemTypeName: 'E2E Plate',
      categoryId: c,
      categoryName: c === C1 ? '10 kg' : '20 kg',
      quantity: n,
      updatedBy: audit().updatedBy,
      updatedAt: new Date(),
    })
  for (const [id, n] of [
    [A1, 1],
    [A2, 2],
  ] as const)
    await db.doc(`assets/${id}`).set({
      assetTag: `PW-ZZST-000${n}`,
      itemTypeId: 'zzst',
      itemTypeName: 'E2E Rower',
      name: 'Rower',
      brand: '',
      model: '',
      serialNo: '',
      locationId: L1.id,
      locationName: L1.name,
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
  await m.ref.update({ locationIds: FieldValue.arrayUnion(L1.id) })
})

afterAll(async () => {
  await db.doc(`users/${managerUid}`).update({ locationIds: originalLocs })
  for (const id of transfers) await db.doc(`transfers/${id}`).delete()
  if (checkId) {
    await db.doc(`stockChecks/${checkId}`).delete()
    for (const n of (
      await db.collection('notifications').where('link', '==', `/stock-checks/${checkId}`).get()
    ).docs)
      await n.ref.delete()
  }
  for (const n of (await db.collection('notifications').where('title', '>=', 'TRF').get()).docs)
    if (n.data().body?.includes('E2E Count')) await n.ref.delete()
  for (const c of [C1, C2, C3]) {
    await wipe(`categories/${c}`, ['history'])
    for (const l of [L1, L2]) await db.doc(`stock/${l.id}_${c}`).delete()
  }
  for (const a of [A1, A2]) await wipe(`assets/${a}`, ['history'])
  for (const p of ['itemTypes/zzsq', 'itemTypes/zzst', `locations/${L1.id}`, `locations/${L2.id}`])
    await db.doc(p).delete()
})

describe('stock check', () => {
  it('admin starts a check with a snapshot of the branch', async () => {
    const admin = await signInAs('admin')
    checkId = await startCheck(L1, admin)
    const c = await check()
    expect(c.status).toBe('counting')
    expect(c.checkNo).toMatch(/^SC-\d{4}-\d{4}$/)
    expect(c.expected).toEqual({ [C1]: 20, [C2]: 8 })
    expect(Object.keys(c.assets).sort()).toEqual([A1, A2])
  })

  it('stock still moves while counting, and stock can be added after a transfer', async () => {
    const admin = await signInAs('admin')
    const t = await createTransfer(
      { from: L1, to: L2, assetIds: [], stock: [{ categoryId: C1, quantity: 5 }], reason: 'e2e' },
      admin,
    )
    transfers.push(t.id)
    // regression: addStock used to overwrite the doc and drop lastTransferId, which the rules refuse
    await addStock(
      { location: L1, categoryId: C1, quantity: 3, purchase: null, note: 'e2e' },
      admin,
    )
    expect(await qty(L1.id, C1)).toBe(18)
  })

  it('the manager counts and submits; they cannot confirm', async () => {
    const manager = await signInAs('manager')
    const c = await check()
    const counts = {
      counted: { [C1]: 18, [C2]: 8, [C3]: 2 },
      assetResults: { [A1]: 'missing' as const, [A2]: 'present' as const },
      notes: { [C1]: 'Two cracked plates thrown away' },
      categories: {
        ...c.categories,
        [C3]: {
          label: 'E2E Plate 25 kg',
          itemTypeId: 'zzsq',
          itemTypeName: 'E2E Plate',
          categoryName: '25 kg',
        },
      },
    }
    await saveCounts(checkId, counts, manager)
    await submitCheck({ ...(await check()), ...counts }, manager)
    expect((await check()).status).toBe('submitted')
    await denied(confirmCheck(checkId, 'ok', manager))
  })

  it('an approver cannot confirm unless settings allow it', async () => {
    const approver = await signInAs('approver')
    const g = (await db.doc('settings/general').get()).data()
    if (!g?.approversConfirmStockChecks) await denied(confirmCheck(checkId, 'ok', approver))
  })

  it('admin confirms: differences applied to current stock, history and missing machine', async () => {
    const admin = await signInAs('admin')
    await confirmCheck(checkId, 'Year-end count', admin)
    const c = (await db.doc(`stockChecks/${checkId}`).get()).data() as StockCheck
    expect(c.status).toBe('confirmed')
    // 18 on record (20 − 5 moved + 3 added), counted 18 vs expected 20: −2 → 16
    expect(await qty(L1.id, C1)).toBe(16)
    expect(await qty(L1.id, C2)).toBe(8)
    expect(await qty(L1.id, C3)).toBe(2)
    expect(((await db.doc(`assets/${A1}`).get()).data() as Asset).status).toBe('missing')
    expect(((await db.doc(`assets/${A2}`).get()).data() as Asset).status).toBe('in_use')
    const h = (await db.doc(`categories/${C1}/history/${checkId}`).get()).data() as HistoryEntry
    expect(historyText(h)).toMatch(
      /Stock check SC-\d{4}-\d{4} at E2E Count Branch: E2E Plate 10 kg counted 18, expected 20, adjusted −2\. Reason: Two cracked plates thrown away\.$/,
    )
    const a = (await db.doc(`assets/${A1}/history/${checkId}`).get()).data() as HistoryEntry
    expect(historyText(a)).toMatch(/marked missing\. Reason: Year-end count\.$/)
  })

  it('a confirmed check cannot be applied twice or forged', async () => {
    const admin = await signInAs('admin')
    await expect(confirmCheck(checkId, 'again', admin)).rejects.toThrow(/submitted/)
    await denied(
      updateDoc(doc(appDb, 'stock', `${L1.id}_${C1}`), {
        quantity: 1, // lowering stock needs a transfer or a confirmed check
        lastCheckId: checkId,
        ...updated(admin),
      }),
    )
  })

  it('a missing machine that turns up is set back by an admin edit', async () => {
    const admin = await signInAs('admin')
    await updateDoc(doc(appDb, 'assets', A1), { status: 'in_use', ...updated(admin) })
    expect(((await db.doc(`assets/${A1}`).get()).data() as Asset).status).toBe('in_use')
  })
})
