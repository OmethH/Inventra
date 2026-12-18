import { afterAll, beforeAll, expect, it } from 'vitest'
import { adminDb, audit, signInAs, wipe } from './helpers'
import { runImport, validateWorkbook, type ImportContext } from '@/services/importer'
import type { Actor } from '@/shared/types'

const db = adminDb()
const LOC = { id: 'zzi1', code: 'ZZI1', name: 'E2E Import Branch', type: 'branch', active: true }
const IND = {
  id: 'zzii',
  code: 'ZZII',
  name: 'E2E Rower',
  trackingMode: 'individual',
  active: true,
}
const QTY = {
  id: 'zziq',
  code: 'ZZIQ',
  name: 'E2E Kettlebell',
  trackingMode: 'quantity',
  active: true,
}
const CAT = { id: 'zzi-8kg', itemTypeId: 'zziq', name: '8 kg', active: true }
const ctx: ImportContext = { locations: [LOC], types: [IND, QTY], categories: [CAT] }
let by: Actor

// Docs must not carry the id field: the rules whitelist keys.
const data = <T extends { id: string }>({ id: _id, ...rest }: T) => rest

const cleanup = async () => {
  for (const d of (await db.collection('assets').where('itemTypeId', '==', IND.id).get()).docs)
    await wipe(d.ref.path, ['history'])
  await wipe(`stock/${LOC.id}_${CAT.id}`)
  await wipe(`categories/${CAT.id}`, ['history'])
  for (const p of [
    `counters/assetTag-${IND.code}`,
    `itemTypes/${IND.id}`,
    `itemTypes/${QTY.id}`,
    `locations/${LOC.id}`,
  ])
    await db.doc(p).delete()
}

beforeAll(async () => {
  await cleanup()
  by = await signInAs('admin')
  await db.doc(`locations/${LOC.id}`).set({ ...data(LOC), address: '', managerIds: [], ...audit() })
  for (const t of [IND, QTY])
    await db.doc(`itemTypes/${t.id}`).set({ ...data(t), description: '', inUse: false, ...audit() })
  await db.doc(`categories/${CAT.id}`).set({ ...data(CAT), sortOrder: 0, ...audit() })
})
afterAll(cleanup)

it('imports valid rows with history, skips invalid ones', async () => {
  const rows = validateWorkbook(
    [
      {
        name: 'Equipment',
        rows: [
          [
            'Type code*',
            'Location code*',
            'Name',
            'Brand',
            'Model',
            'Serial no',
            'Status',
            'Condition',
            'Purchase date',
            'Purchase cost',
          ],
          [
            'ZZII',
            'ZZI1',
            'Rower A',
            'Concept',
            'D',
            'SN-1',
            'In use',
            'Good',
            '18/12/2026',
            250000,
          ],
          ['ZZII', 'ZZI1', 'Rower B', '', '', 'SN-2', '', '', '', ''],
          ['ZZII', 'NOPE', 'Bad row', '', '', '', '', '', '', ''],
        ],
      },
      {
        name: 'Stock',
        rows: [
          [
            'Location code*',
            'Type code*',
            'Category*',
            'Quantity*',
            'Purchase date',
            'Total cost',
            'Supplier',
            'Note',
          ],
          ['ZZI1', 'ZZIQ', '8 KG', 6, '2026-12-18', 30000, 'ABC Fitness', ''],
          ['ZZI1', 'ZZIQ', '8 kg', -2, '', '', '', ''],
        ],
      },
    ],
    ctx,
  )
  expect(rows.filter((r) => r.errors.length).map((r) => r.rowNo)).toEqual([4, 3])
  let progress = 0
  const res = await runImport(rows, by, (n) => (progress = n))
  expect(res).toEqual({ imported: 3, failed: [] })
  expect(progress).toBe(3)

  const assets = (await db.collection('assets').where('itemTypeId', '==', IND.id).get()).docs
    .map((d) => d.data())
    .sort((a, b) => a.assetTag.localeCompare(b.assetTag))
  expect(assets.map((a) => [a.assetTag, a.name, a.locationId])).toEqual([
    ['PW-ZZII-0001', 'Rower A', 'zzi1'],
    ['PW-ZZII-0002', 'Rower B', 'zzi1'],
  ])
  expect(assets[0].purchaseCost).toBe(250000)
  expect(assets[0].purchaseDate).toBe('2026-12-18')
  const h = (await db.collection('assets').where('assetTag', '==', 'PW-ZZII-0001').get()).docs[0]
  expect((await h.ref.collection('history').get()).docs.map((d) => d.data().type)).toEqual([
    'added',
  ])

  expect((await db.doc(`stock/${LOC.id}_${CAT.id}`).get()).data()?.quantity).toBe(6)
  const ch = (await db.collection(`categories/${CAT.id}/history`).get()).docs.map((d) => d.data())
  expect(ch).toHaveLength(1)
  expect(ch[0].purchase).toMatchObject({ cost: 30000, supplier: 'ABC Fitness' })
  expect((await db.doc(`itemTypes/${IND.id}`).get()).data()?.inUse).toBe(true)
})
