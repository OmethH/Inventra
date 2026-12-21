import {
  collection,
  deleteField,
  doc,
  getDoc,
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

/** Phase 4 C: two-step when switched on in settings, except Scrap moves and reversals. */
export async function isTwoStep(input: Pick<TransferInput, 'to' | 'reversalOf'>) {
  if (input.to.id === SCRAP_ID || input.reversalOf) return false
  const g = await getDoc(doc(db, 'settings', 'general'))
  return g.data()?.twoStepTransfers === true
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
  const twoStep = await isTwoStep(input)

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
      if (a.transit)
        throw new Error(
          `${a.assetTag} is still in transit (${a.transit.transferNo}): receive it first.`,
        )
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
      status: twoStep ? 'in_transit' : 'completed',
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
        // two-step: shown at the destination as In transit until received
        transit: twoStep ? { ...ref, fromLocationName: from.name } : deleteField(),
        lastTransferId: tRef.id,
        updatedBy: by,
        updatedAt: now,
      })
      tx.set(doc(collection(snap.ref, 'history')), hist)
    })
    input.stock.forEach((l, i) => {
      const s = src[i].data() as Stock
      tx.set(doc(collection(db, 'categories', l.categoryId, 'history')), {
        ...hist,
        locationIds: [from.id, to.id],
        quantity: l.quantity,
        categoryLabel: `${s.itemTypeName} ${s.categoryName}`,
      })
      tx.update(src[i].ref, {
        quantity: s.quantity - l.quantity,
        lastTransferId: tRef.id,
        updatedBy: by,
        updatedAt: now,
      })
      if (twoStep) return // the destination's stock goes up on receipt
      tx.set(
        dst[i].ref,
        {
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
        },
        { merge: true },
      ) // keep lastCheckId: the rules refuse dropping it
    })
    if (original) tx.update(original.ref, { reversedBy: { id: tRef.id, transferNo } })
    hooks?.write(tx, { id: tRef.id, transferNo })
    notify(
      tx,
      settings,
      {
        event: 'transfer_created',
        title: `${transferNo}: ${from.name} → ${to.name}${twoStep ? ' (in transit)' : ''}`,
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
  if (t.status === 'in_transit') throw new Error('Receive this transfer before reversing it.')
  if (t.received && receiptShort(t))
    throw new Error('Part of this transfer did not arrive: make a new transfer for what did.')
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

export interface ReceiptInput {
  /** Quantity that arrived per category (0..sent). */
  stockQty: Record<string, number>
  /** Machines that arrived; the others are marked missing. */
  assetIds: string[]
  note: string
}

/** Anything sent that did not arrive. */
export const receiptShort = (
  t: Pick<Transfer, 'stockQty' | 'assetIds'>,
  r = (t as Transfer).received,
) =>
  !!r &&
  (Object.entries(t.stockQty).some(([c, q]) => (r.stockQty[c] ?? 0) < q) ||
    t.assetIds.some((id) => !r.assetIds.includes(id)))

export function validateReceipt(t: Pick<Transfer, 'stockQty' | 'assetIds'>, r: ReceiptInput) {
  for (const [c, sent] of Object.entries(t.stockQty)) {
    const got = r.stockQty[c]
    if (!Number.isInteger(got) || got < 0 || got > sent)
      return `Received quantities must be whole numbers from 0 to what was sent (${sent}).`
  }
  if (r.assetIds.some((id) => !t.assetIds.includes(id)))
    return 'That equipment was not on this transfer.'
  if (receiptShort(t, { ...r, by: null as never, at: null as never }) && !r.note.trim())
    return 'Say what happened to what did not arrive.'
  return null
}

/**
 * Confirms receipt of a two-step transfer in one transaction (Phase 4 C): what arrived is added to
 * the destination's stock, machines stop being in transit, a shortfall gets an adjustment history
 * entry, a machine that did not arrive is marked missing, and admins are notified.
 */
export async function receiveTransfer(t: Transfer & { id: string }, r: ReceiptInput, by: Actor) {
  const err = validateReceipt(t, r)
  if (err) throw new Error(err)
  const settings = await loadSettings()
  await runTransaction(db, async (tx) => {
    const tRef = doc(db, 'transfers', t.id)
    const cur = (await tx.get(tRef)).data() as Transfer | undefined
    if (cur?.status !== 'in_transit') throw new Error('This transfer has already been received.')
    const cats = Object.keys(t.stockQty).filter((c) => r.stockQty[c] > 0)
    const dst = await Promise.all(
      cats.map((c) => tx.get(doc(db, 'stock', stockId(t.toLocationId, c)))),
    )
    const assets = await Promise.all(t.assetIds.map((id) => tx.get(doc(db, 'assets', id))))
    const now = serverTimestamp()
    const line = (c: string) => t.lines.find((l) => l.kind === 'stock' && l.categoryId === c)
    tx.update(tRef, {
      status: 'completed',
      received: { by, at: now, note: r.note.trim(), stockQty: r.stockQty, assetIds: r.assetIds },
    })
    cats.forEach((c, i) => {
      const l = line(c) as Extract<Transfer['lines'][number], { kind: 'stock' }>
      tx.set(
        dst[i].ref,
        {
          locationId: t.toLocationId,
          locationName: t.toLocationName,
          itemTypeId: l.itemTypeId,
          itemTypeName: l.itemTypeName,
          categoryId: c,
          categoryName: l.categoryName,
          quantity: ((dst[i].data() as Stock | undefined)?.quantity ?? 0) + r.stockQty[c],
          lastTransferId: t.id,
          updatedBy: by,
          updatedAt: now,
        },
        { merge: true },
      )
    })
    for (const [c, sent] of Object.entries(t.stockQty)) {
      if (r.stockQty[c] >= sent) continue
      const l = line(c) as Extract<Transfer['lines'][number], { kind: 'stock' }>
      tx.set(doc(db, 'categories', c, 'history', t.id), {
        type: 'adjustment',
        source: 'receipt',
        refId: t.id,
        refNo: t.transferNo,
        locationName: t.toLocationName,
        locationIds: [t.toLocationId],
        expected: sent,
        counted: r.stockQty[c],
        delta: r.stockQty[c] - sent,
        categoryLabel: `${l.itemTypeName} ${l.categoryName}`,
        reason: r.note.trim(),
        at: now,
        by,
      })
    }
    assets.forEach((snap) => {
      const a = snap.data() as Asset | undefined
      if (!a?.transit) return
      const arrived = r.assetIds.includes(snap.id)
      tx.update(snap.ref, {
        transit: deleteField(),
        ...(arrived ? {} : { status: 'missing' }),
        updatedBy: by,
        updatedAt: now,
      })
      if (!arrived)
        tx.set(doc(db, 'assets', snap.id, 'history', t.id), {
          type: 'adjustment',
          source: 'receipt',
          refId: t.id,
          refNo: t.transferNo,
          locationName: t.toLocationName,
          result: 'missing',
          reason: r.note.trim(),
          at: now,
          by,
        })
    })
    const short = receiptShort(t, { ...r, by, at: null as never })
    notify(
      tx,
      settings,
      {
        event: 'transfer_received',
        title: `${t.transferNo} received at ${t.toLocationName}${short ? ' with a shortfall' : ''}`,
        body: short ? r.note.trim() : 'Everything arrived.',
        link: `/transfers?open=${t.id}`,
        locationIds: [t.fromLocationId, t.toLocationId],
      },
      by,
    )
  })
}
