import {
  collection,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore'
import { db } from '@/firebase'
import { loadSettings, notify } from '@/services/notify'
import { stockId } from '@/services/stock'
import { colomboYear } from '@/services/transfers'
import {
  SCRAP_ID,
  type Actor,
  type Asset,
  type AssetCheck,
  type Stock,
  type StockCheck,
} from '@/shared/types'

export type StockCheckRow = StockCheck & { id: string }

/** `SC-2026-0004` */
export const checkNumber = (year: number, n: number) => `SC-${year}-${String(n).padStart(4, '0')}`

export interface CategoryDiff {
  categoryId: string
  label: string
  expected: number
  counted: number | null // null: not counted yet
  delta: number
  note: string
}
export interface AssetDiff {
  assetId: string
  tag: string
  name: string
  result: AssetCheck | null
  /** What confirming does to the machine: missing → marked missing, present while missing → found. */
  change: 'missing' | 'found' | 'damaged' | null
  note: string
}

type Counts = Pick<
  StockCheck,
  'expected' | 'categories' | 'assets' | 'counted' | 'assetResults' | 'notes'
>

/** Every category line (expected or found) and machine line, with what differs. */
export function differences(c: Counts) {
  const ids = [...new Set([...Object.keys(c.expected), ...Object.keys(c.counted)])]
  const categories: CategoryDiff[] = ids
    .map((id) => {
      const expected = c.expected[id] ?? 0
      const counted = id in c.counted ? c.counted[id] : null
      return {
        categoryId: id,
        label: c.categories[id]?.label ?? id,
        expected,
        counted,
        delta: counted == null ? 0 : counted - expected,
        note: c.notes[id] ?? '',
      }
    })
    .sort((a, b) => a.label.localeCompare(b.label))
  const assets: AssetDiff[] = Object.entries(c.assets)
    .map(([id, a]) => {
      const result = c.assetResults[id] ?? null
      return {
        assetId: id,
        tag: a.tag,
        name: a.name,
        result,
        change:
          result === 'missing'
            ? a.status === 'missing'
              ? null
              : ('missing' as const)
            : result === 'present' && a.status === 'missing'
              ? ('found' as const)
              : result === 'damaged'
                ? ('damaged' as const)
                : null,
        note: c.notes[id] ?? '',
      }
    })
    .sort((a, b) => a.tag.localeCompare(b.tag))
  return {
    categories,
    assets,
    changed: categories.filter((l) => l.delta !== 0).length + assets.filter((a) => a.change).length,
  }
}

/** Ready to submit: every line counted with a whole number, every machine marked. */
export function validateCounts(c: Counts): string | null {
  const d = differences(c)
  const bad = d.categories.find(
    (l) => l.counted == null || !Number.isInteger(l.counted) || l.counted < 0,
  )
  if (bad) return `Enter the count for ${bad.label} (0 if none).`
  const unmarked = d.assets.find((a) => !a.result)
  if (unmarked) return `Mark ${unmarked.tag} as present, missing or damaged.`
  return null
}

/** Starts a check at one location: snapshots its stock and machines now. */
export async function startCheck(location: { id: string; name: string }, by: Actor) {
  if (location.id === SCRAP_ID) throw new Error('Scrap is not counted.')
  const [stock, assets] = await Promise.all([
    getDocs(query(collection(db, 'stock'), where('locationId', '==', location.id))),
    getDocs(query(collection(db, 'assets'), where('locationId', '==', location.id))),
  ])
  const expected: Record<string, number> = {}
  const categories: StockCheck['categories'] = {}
  for (const d of stock.docs) {
    const s = d.data() as Stock
    if (s.quantity <= 0) continue
    expected[s.categoryId] = s.quantity
    categories[s.categoryId] = {
      label: `${s.itemTypeName} ${s.categoryName}`,
      itemTypeId: s.itemTypeId,
      itemTypeName: s.itemTypeName,
      categoryName: s.categoryName,
    }
  }
  const machines: StockCheck['assets'] = {}
  for (const d of assets.docs) {
    const a = d.data() as Asset
    if (['scrapped', 'sold'].includes(a.status) || a.transit) continue
    machines[d.id] = { tag: a.assetTag, name: a.name, status: a.status }
  }
  const year = colomboYear(new Date())
  return runTransaction(db, async (tx) => {
    const counterRef = doc(db, 'counters', `check-${year}`)
    const n = (((await tx.get(counterRef)).data()?.value as number | undefined) ?? 0) + 1
    const ref = doc(collection(db, 'stockChecks'))
    const now = serverTimestamp()
    tx.set(counterRef, { value: n })
    tx.set(ref, {
      checkNo: checkNumber(year, n),
      locationId: location.id,
      locationName: location.name,
      status: 'counting',
      expected,
      categories,
      assets: machines,
      counted: {},
      assetResults: {},
      notes: {},
      submittedBy: null,
      submittedAt: null,
      reviewNote: '',
      confirmedBy: null,
      confirmedAt: null,
      createdBy: by,
      createdAt: now,
      updatedBy: by,
      updatedAt: now,
    })
    return ref.id
  })
}

/** Saves counting progress (the manager on their phone, or an admin). */
export const saveCounts = (
  id: string,
  c: Pick<StockCheck, 'counted' | 'assetResults' | 'notes' | 'categories'>,
  by: Actor,
) =>
  updateDoc(doc(db, 'stockChecks', id), {
    counted: c.counted,
    assetResults: c.assetResults,
    notes: c.notes,
    categories: c.categories,
    updatedBy: by,
    updatedAt: serverTimestamp(),
  })

/** Saves and hands the counts in for review. */
export async function submitCheck(check: StockCheckRow, by: Actor) {
  const err = validateCounts(check)
  if (err) throw new Error(err)
  const settings = await loadSettings()
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'stockChecks', check.id)
    const cur = (await tx.get(ref)).data() as StockCheck
    if (cur.status !== 'counting') throw new Error('This check is no longer open for counting.')
    const now = serverTimestamp()
    tx.update(ref, {
      counted: check.counted,
      assetResults: check.assetResults,
      notes: check.notes,
      categories: check.categories,
      status: 'submitted',
      submittedBy: by,
      submittedAt: now,
      updatedBy: by,
      updatedAt: now,
    })
    const n = differences(check).changed
    notify(
      tx,
      settings,
      {
        event: 'stock_check_submitted',
        title: `${check.checkNo} at ${check.locationName} ready for review`,
        body: n ? `${n} difference${n === 1 ? '' : 's'} to confirm.` : 'Everything matched.',
        link: `/stock-checks/${check.id}`,
        locationIds: [check.locationId],
      },
      by,
    )
  })
}

/** Back to counting (recount) or cancelled, by an admin. */
export const reopenCheck = (id: string, status: 'counting' | 'cancelled', by: Actor) =>
  updateDoc(doc(db, 'stockChecks', id), {
    status,
    ...(status === 'counting' ? { submittedBy: null, submittedAt: null } : {}),
    updatedBy: by,
    updatedAt: serverTimestamp(),
  })

/**
 * Confirms a submitted check in one transaction: each counted difference is applied to the
 * current quantity (so transfers made since the snapshot are kept), with an adjustment history
 * entry; machines marked missing become Missing, missing ones found again go back In use, damaged
 * ones get a history note. A quantity can never go below zero.
 */
export async function confirmCheck(id: string, reviewNote: string, by: Actor) {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'stockChecks', id)
    const c = (await tx.get(ref)).data() as StockCheck | undefined
    if (!c) throw new Error('Stock check not found.')
    if (c.status !== 'submitted') throw new Error('Only a submitted check can be confirmed.')
    const d = differences(c)
    const lines = d.categories.filter((l) => l.delta !== 0)
    const stockSnaps = await Promise.all(
      lines.map((l) => tx.get(doc(db, 'stock', stockId(c.locationId, l.categoryId)))),
    )
    const machines = d.assets.filter((a) => a.change)
    const assetSnaps = await Promise.all(machines.map((a) => tx.get(doc(db, 'assets', a.assetId))))

    const now = serverTimestamp()
    const reason = (note: string) => note.trim() || reviewNote.trim()
    lines.forEach((l, i) => {
      const s = stockSnaps[i].data() as Stock | undefined
      const qty = (s?.quantity ?? 0) + l.delta
      if (qty < 0)
        throw new Error(
          `${l.label}: only ${s?.quantity ?? 0} on record now, cannot take away ${-l.delta}.`,
        )
      if (s)
        tx.update(stockSnaps[i].ref, {
          quantity: qty,
          lastCheckId: id,
          updatedBy: by,
          updatedAt: now,
        })
      else {
        const cat = c.categories[l.categoryId]
        tx.set(stockSnaps[i].ref, {
          locationId: c.locationId,
          locationName: c.locationName,
          itemTypeId: cat.itemTypeId,
          itemTypeName: cat.itemTypeName,
          categoryId: l.categoryId,
          categoryName: cat.categoryName,
          quantity: qty,
          lastCheckId: id,
          updatedBy: by,
          updatedAt: now,
        })
      }
      tx.set(doc(db, 'categories', l.categoryId, 'history', id), {
        type: 'adjustment',
        source: 'stock_check',
        refId: id,
        refNo: c.checkNo,
        locationName: c.locationName,
        locationIds: [c.locationId],
        expected: l.expected,
        counted: l.counted,
        delta: l.delta,
        categoryLabel: l.label,
        reason: reason(l.note),
        at: now,
        by,
      })
    })
    machines.forEach((m, i) => {
      const a = assetSnaps[i].data() as Asset | undefined
      // moved or disposed of since the count: leave it alone
      if (!a || a.locationId !== c.locationId || ['scrapped', 'sold'].includes(a.status)) return
      if (m.change === 'missing' && a.status !== 'missing')
        tx.update(assetSnaps[i].ref, {
          status: 'missing',
          lastCheckId: id,
          updatedBy: by,
          updatedAt: now,
        })
      if (m.change === 'found' && a.status === 'missing')
        tx.update(assetSnaps[i].ref, {
          status: 'in_use',
          lastCheckId: id,
          updatedBy: by,
          updatedAt: now,
        })
      tx.set(doc(db, 'assets', m.assetId, 'history', id), {
        type: 'adjustment',
        source: 'stock_check',
        refId: id,
        refNo: c.checkNo,
        locationName: c.locationName,
        result: m.change,
        reason: reason(m.note),
        at: now,
        by,
      })
    })
    tx.update(ref, {
      status: 'confirmed',
      reviewNote: reviewNote.trim(),
      confirmedBy: by,
      confirmedAt: now,
      updatedBy: by,
      updatedAt: now,
    })
  })
}
