import {
  collection,
  deleteField,
  doc,
  runTransaction,
  serverTimestamp,
  type DocumentSnapshot,
  type Transaction,
} from 'firebase/firestore'
import { db } from '@/firebase'
import { loadSettings, notify } from '@/services/notify'
import { lineLabel } from '@/shared/format'
import { stockId } from '@/services/stock'
import {
  SCRAP_ID,
  type Actor,
  type Asset,
  type Disposal,
  type Stock,
  type Transfer,
  type TransferLine,
} from '@/shared/types'

export interface TransferInput {
  from: { id: string; name: string }
  to: { id: string; name: string }
  assetIds: string[]
  stock: { categoryId: string; quantity: number }[]
  reason: string
  /** Required when moving to Scrap. */
  disposal?: Disposal
  /** Set by reverseTransfer only. */
  reversalOf?: { id: string; transferNo: string }
  /** Moving to Scrap: the disposal request being approved (set by approveDisposal only). */
  disposalId?: string
}

/** Extra reads/writes run inside the transfer's transaction (used by disposal approval). */
export interface TransferHooks {
  read(tx: Transaction): Promise<void>
  write(tx: Transaction, t: { id: string; transferNo: string }): void
}

/** `TRF-2026-0001` */
export const transferNumber = (year: number, n: number) =>
  `TRF-${year}-${String(n).padStart(4, '0')}`

/** Reference numbers are sequential per calendar year in Sri Lanka time. */
export const colomboYear = (d: Date) =>
  Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', year: 'numeric' }).format(d))

/** Checks that need no database reads. Returns an error message, or null if the input is acceptable. */
export function validateTransferInput(t: TransferInput): string | null {
  if (!t.from.id || !t.to.id) return 'Choose both locations.'
  if (t.from.id === t.to.id) return 'From and To must be different locations.'
  if (!t.assetIds.length && !t.stock.length) return 'Add at least one item to transfer.'
  if (new Set(t.assetIds).size !== t.assetIds.length) return 'The same equipment is listed twice.'
  if (new Set(t.stock.map((l) => l.categoryId)).size !== t.stock.length)
    return 'The same stock item is listed twice.'
  if (t.stock.some((l) => !Number.isInteger(l.quantity) || l.quantity < 1))
    return 'Quantities must be whole numbers of at least 1.'
  if (t.from.id === SCRAP_ID && !t.reversalOf)
    return 'Items leave Scrap only by reversing the transfer that put them there.'
  if (t.to.id === SCRAP_ID) {
    if (!t.disposalId) return 'Moving to Scrap needs approval: send a disposal request instead.'
    const d = t.disposal
    if (!d) return 'Moving to Scrap needs an outcome (scrapped or sold).'
    if (d.outcome === 'sold') {
      if (!d.buyer?.trim()) return 'Enter the buyer.'
      if (d.amount == null || !(d.amount >= 0)) return 'Enter the sale amount.'
    }
  }
  return null
}

/** New status for an asset arriving at `toId`. */
export function arrivalStatus(asset: Pick<Asset, 'status'>, toId: string, disposal?: Disposal) {
  if (toId === SCRAP_ID) return disposal!.outcome
  // Coming back out of Scrap (a reversal) puts it back into service.
  if (asset.status === 'scrapped' || asset.status === 'sold') return 'in_use'
  return asset.status
}

/**
 * Moves equipment and stock between two locations in one Firestore transaction:
 * next TRF number, the transfer doc, each asset's location/status, source and destination stock,
 * and a history entry on every asset and category moved. Any failed check aborts everything.
 * Firestore retries the transaction if a read doc changes underneath it, so two transfers of the
 * same stock cannot both succeed when there is only enough for one.
 */
export async function createTransfer(
  input: TransferInput,
  by: Actor,
  hooks?: TransferHooks,
): Promise<{ id: string; transferNo: string }> {
  const problem = validateTransferInput(input)
  if (problem) throw new Error(problem)
  const { from, to } = input
  const settings = await loadSettings()

  return runTransaction(db, async (tx) => {
    // ---- reads (all before any write)
    const year = colomboYear(new Date())
    const counterRef = doc(db, 'counters', `transfer-${year}`)
    const counter = await tx.get(counterRef)
    const assets = await Promise.all(input.assetIds.map((id) => tx.get(doc(db, 'assets', id))))
    const src = await Promise.all(
      input.stock.map((l) => tx.get(doc(db, 'stock', stockId(from.id, l.categoryId)))),
    )
    const dst = await Promise.all(
      input.stock.map((l) => tx.get(doc(db, 'stock', stockId(to.id, l.categoryId)))),
    )
    const original = input.reversalOf
      ? await tx.get(doc(db, 'transfers', input.reversalOf.id))
      : null
    await hooks?.read(tx)

    // ---- checks against current data
    const lines: TransferLine[] = []
    assets.forEach((snap: DocumentSnapshot) => {
      const a = snap.data() as Asset | undefined
      if (!a) throw new Error('Equipment not found.')
      if (a.locationId !== from.id) throw new Error(`${a.assetTag} is not at ${from.name}.`)
      if ((a.status === 'scrapped' || a.status === 'sold') && !input.reversalOf)
        throw new Error(`${a.assetTag} has been disposed of.`)
      lines.push({
        kind: 'asset',
        assetId: snap.id,
        assetTag: a.assetTag,
        name: a.name,
        itemTypeId: a.itemTypeId,
        itemTypeName: a.itemTypeName,
      })
    })
    input.stock.forEach((l, i) => {
      const s = src[i].data() as Stock | undefined
      const have = s?.quantity ?? 0
      if (!s || have < l.quantity)
        throw new Error(
          `Only ${have} of ${s ? `${s.itemTypeName} ${s.categoryName}` : 'that item'} at ${from.name}.`,
        )
      lines.push({
        kind: 'stock',
        categoryId: l.categoryId,
        categoryName: s.categoryName,
        itemTypeId: s.itemTypeId,
        itemTypeName: s.itemTypeName,
        quantity: l.quantity,
      })
    })
    if (original) {
      const o = original.data() as Transfer | undefined
      if (!o) throw new Error('Original transfer not found.')
      if (o.reversedBy)
        throw new Error(`${o.transferNo} has already been reversed by ${o.reversedBy.transferNo}.`)
    }

    // ---- writes
    const n = ((counter.data()?.value as number | undefined) ?? 0) + 1
    const transferNo = transferNumber(year, n)
    const tRef = doc(collection(db, 'transfers'))
    const ref = { transferId: tRef.id, transferNo }
    const now = serverTimestamp()
    const stockQty = Object.fromEntries(input.stock.map((l) => [l.categoryId, l.quantity]))

    tx.set(counterRef, { value: n })
    tx.set(tRef, {
      transferNo,
      date: now,
      fromLocationId: from.id,
      fromLocationName: from.name,
      toLocationId: to.id,
      toLocationName: to.name,
      locationIds: [from.id, to.id],
      itemTypeIds: [...new Set(lines.map((l) => l.itemTypeId))],
      assetIds: input.assetIds,
      stockQty,
      lines,
      totalQty: lines.reduce((sum, l) => sum + (l.kind === 'asset' ? 1 : l.quantity), 0),
      reason: input.reason.trim(),
      createdBy: by,
      createdAt: now,
      status: 'completed',
      ...(input.disposal && to.id === SCRAP_ID ? { disposal: cleanDisposal(input.disposal) } : {}),
      ...(input.reversalOf ? { reversalOf: input.reversalOf } : {}),
      ...(input.disposalId ? { disposalId: input.disposalId } : {}),
    })

    const hist = {
      type: 'transfer',
      at: now,
      by,
      ...ref,
      fromLocationName: from.name,
      toLocationName: to.name,
      ...(to.id === SCRAP_ID && input.disposal ? { disposal: cleanDisposal(input.disposal) } : {}),
    }
    assets.forEach((snap) => {
      const a = snap.data() as Asset
      tx.update(snap.ref, {
        locationId: to.id,
        locationName: to.name,
        status: arrivalStatus(a, to.id, input.disposal),
        disposal: to.id === SCRAP_ID ? cleanDisposal(input.disposal!) : deleteField(),
        lastTransferId: tRef.id,
        updatedBy: by,
        updatedAt: now,
      })
      tx.set(doc(collection(snap.ref, 'history')), hist)
    })
    input.stock.forEach((l, i) => {
      const s = src[i].data() as Stock
      tx.update(src[i].ref, {
        quantity: s.quantity - l.quantity,
        lastTransferId: tRef.id,
        updatedBy: by,
        updatedAt: now,
      })
      tx.set(dst[i].ref, {
        locationId: to.id,
        locationName: to.name,
        itemTypeId: s.itemTypeId,
        itemTypeName: s.itemTypeName,
        categoryId: l.categoryId,
        categoryName: s.categoryName,
        quantity: ((dst[i].data() as Stock | undefined)?.quantity ?? 0) + l.quantity,
        lastTransferId: tRef.id,
        updatedBy: by,
        updatedAt: now,
      })
      tx.set(doc(collection(db, 'categories', l.categoryId, 'history')), {
        ...hist,
        locationIds: [from.id, to.id],
        quantity: l.quantity,
        categoryLabel: `${s.itemTypeName} ${s.categoryName}`,
      })
    })
    if (original) tx.update(original.ref, { reversedBy: { id: tRef.id, transferNo } })
    hooks?.write(tx, { id: tRef.id, transferNo })
    notify(
      tx,
      settings,
      {
        event: 'transfer_created',
        title: `${transferNo}: ${from.name} → ${to.name}`,
        body:
          lines.map(lineLabel).join(', ') + (input.reason.trim() ? `. ${input.reason.trim()}` : ''),
        link: `/transfers?open=${tRef.id}`,
        locationIds: [from.id, to.id],
      },
      by,
    )
    return { id: tRef.id, transferNo }
  })
}

const cleanDisposal = (d: Disposal): Disposal =>
  d.outcome === 'sold'
    ? { outcome: 'sold', buyer: d.buyer!.trim(), amount: Number(d.amount) }
    : { outcome: 'scrapped' }

/** Creates the opposite transfer, linked both ways. Equipment returned from Scrap goes back into use. */
export async function reverseTransfer(t: Transfer & { id: string }, by: Actor) {
  if (t.reversedBy) throw new Error(`${t.transferNo} has already been reversed.`)
  if (t.reversalOf)
    throw new Error('A reversal cannot itself be reversed. Make a new transfer instead.')
  return createTransfer(
    {
      from: { id: t.toLocationId, name: t.toLocationName },
      to: { id: t.fromLocationId, name: t.fromLocationName },
      assetIds: t.assetIds,
      stock: Object.entries(t.stockQty).map(([categoryId, quantity]) => ({ categoryId, quantity })),
      reason: `Reversal of ${t.transferNo}`,
      reversalOf: { id: t.id, transferNo: t.transferNo },
    },
    by,
  )
}
