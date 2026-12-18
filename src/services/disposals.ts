import {
  collection,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore'
import { db } from '@/firebase'
import { loadSettings, notify } from '@/services/notify'
import { stockId } from '@/services/stock'
import { createTransfer } from '@/services/transfers'
import {
  SCRAP_ID,
  type Actor,
  type ApproverStamp,
  type Asset,
  type DisposalRequest,
  type Stock,
} from '@/shared/types'

export interface DisposalInput {
  from: { id: string; name: string }
  asset?: { id: string; label: string; itemTypeId: string }
  stock?: { categoryId: string; quantity: number; label: string; itemTypeId: string }
  outcome: 'scrapped' | 'sold'
  buyer?: string
  amount?: number | null
  reason: string
}

export function validateDisposal(d: DisposalInput): string | null {
  if (!d.from.id || d.from.id === SCRAP_ID) return 'Choose where the item is now.'
  if (!d.asset && !d.stock) return 'Choose the item.'
  if (d.stock && (!Number.isInteger(d.stock.quantity) || d.stock.quantity < 1))
    return 'Quantity must be a whole number of at least 1.'
  if (d.outcome === 'sold') {
    if (!d.buyer?.trim()) return 'Enter the buyer.'
    if (d.amount == null || !(d.amount >= 0)) return 'Enter the sale amount.'
  }
  if (!d.reason.trim()) return 'Give a reason.'
  return null
}

/** Admin asks to scrap or sell an item. Nothing moves until an approver approves. */
export async function requestDisposal(d: DisposalInput, by: Actor) {
  const err = validateDisposal(d)
  if (err) throw new Error(err)
  if (d.asset) {
    const pending = await getDocs(
      query(
        collection(db, 'disposals'),
        where('assetId', '==', d.asset.id),
        where('status', '==', 'pending'),
      ),
    )
    if (!pending.empty) throw new Error('A disposal request for this equipment is already pending.')
  }
  const settings = await loadSettings()
  return runTransaction(db, async (tx) => {
    if (d.asset) {
      const a = (await tx.get(doc(db, 'assets', d.asset.id))).data() as Asset | undefined
      if (!a || a.locationId !== d.from.id)
        throw new Error(`This equipment is not at ${d.from.name}.`)
      if (a.status === 'scrapped' || a.status === 'sold') throw new Error('Already disposed of.')
    } else {
      const s = (await tx.get(doc(db, 'stock', stockId(d.from.id, d.stock!.categoryId)))).data() as
        Stock | undefined
      if ((s?.quantity ?? 0) < d.stock!.quantity)
        throw new Error(`Only ${s?.quantity ?? 0} at ${d.from.name}.`)
    }
    const ref = doc(collection(db, 'disposals'))
    const now = serverTimestamp()
    const sold = d.outcome === 'sold'
    const label = d.asset?.label ?? `${d.stock!.quantity} x ${d.stock!.label}`
    tx.set(ref, {
      kind: d.asset ? 'asset' : 'stock',
      assetId: d.asset?.id ?? null,
      categoryId: d.stock?.categoryId ?? null,
      quantity: d.stock?.quantity ?? null,
      itemTypeId: (d.asset ?? d.stock)!.itemTypeId,
      itemLabel: d.asset?.label ?? d.stock!.label,
      fromLocationId: d.from.id,
      fromLocationName: d.from.name,
      outcome: d.outcome,
      buyer: sold ? d.buyer!.trim() : null,
      amount: sold ? Number(d.amount) : null,
      reason: d.reason.trim(),
      status: 'pending',
      decision: null,
      transferId: null,
      transferNo: null,
      createdBy: by,
      createdAt: now,
      updatedBy: by,
      updatedAt: now,
    })
    notify(
      tx,
      settings,
      {
        event: 'disposal_requested',
        title: `Disposal requested: ${label} (${sold ? 'sell' : 'scrap'})`,
        body: `${d.from.name}. ${d.reason.trim()}${sold ? ` Buyer ${d.buyer!.trim()}, LKR ${Number(d.amount).toLocaleString('en-LK')}.` : ''}`,
        link: `/approvals?disposal=${ref.id}`,
        locationIds: [],
      },
      by,
    )
    return ref.id
  })
}

const plain = ({ designation: _d, ...a }: ApproverStamp): Actor => a

/** Approver approves: the transfer to Scrap runs in the same transaction as the approval. */
export async function approveDisposal(
  x: DisposalRequest & { id: string },
  note: string,
  approver: ApproverStamp,
) {
  const settings = await loadSettings()
  const by = plain(approver)
  const ref = doc(db, 'disposals', x.id)
  return createTransfer(
    {
      from: { id: x.fromLocationId, name: x.fromLocationName },
      to: { id: SCRAP_ID, name: 'Scrap' },
      assetIds: x.assetId ? [x.assetId] : [],
      stock: x.categoryId ? [{ categoryId: x.categoryId, quantity: x.quantity! }] : [],
      reason: `Disposal approved: ${x.reason}`,
      disposal:
        x.outcome === 'sold'
          ? { outcome: 'sold', buyer: x.buyer!, amount: x.amount! }
          : { outcome: 'scrapped' },
      disposalId: x.id,
    },
    by,
    {
      async read(tx) {
        const cur = (await tx.get(ref)).data() as DisposalRequest | undefined
        if (cur?.status !== 'pending') throw new Error('This request is no longer pending.')
      },
      write(tx, t) {
        const now = serverTimestamp()
        tx.update(ref, {
          status: 'approved',
          decision: { by: approver, at: now, note: note.trim() },
          transferId: t.id,
          transferNo: t.transferNo,
          updatedBy: by,
          updatedAt: now,
        })
        notify(
          tx,
          settings,
          {
            event: 'disposal_decided',
            title: `Disposal approved: ${x.itemLabel} (${t.transferNo})`,
            body: `${x.outcome === 'sold' ? `Sold to ${x.buyer}` : 'Scrapped'}. Approved by ${approver.name}.`,
            link: `/transfers?open=${t.id}`,
            locationIds: [],
            requesterId: x.createdBy.id,
          },
          by,
        )
      },
    },
  )
}

export async function rejectDisposal(
  x: DisposalRequest & { id: string },
  reason: string,
  approver: ApproverStamp,
) {
  if (!reason.trim()) throw new Error('Give a reason for rejecting.')
  const settings = await loadSettings()
  const by = plain(approver)
  const ref = doc(db, 'disposals', x.id)
  await runTransaction(db, async (tx) => {
    const cur = (await tx.get(ref)).data() as DisposalRequest | undefined
    if (cur?.status !== 'pending') throw new Error('This request is no longer pending.')
    const now = serverTimestamp()
    tx.update(ref, {
      status: 'rejected',
      decision: { by: approver, at: now, note: reason.trim() },
      updatedBy: by,
      updatedAt: now,
    })
    notify(
      tx,
      settings,
      {
        event: 'disposal_decided',
        title: `Disposal rejected: ${x.itemLabel}`,
        body: `Reason: ${reason.trim()}`,
        link: `/approvals?disposal=${x.id}`,
        locationIds: [],
        requesterId: x.createdBy.id,
      },
      by,
    )
  })
}

export async function withdrawDisposal(x: DisposalRequest & { id: string }, by: Actor) {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'disposals', x.id)
    const cur = (await tx.get(ref)).data() as DisposalRequest | undefined
    if (cur?.status !== 'pending') throw new Error('This request is no longer pending.')
    tx.update(ref, { status: 'withdrawn', updatedBy: by, updatedAt: serverTimestamp() })
  })
}
