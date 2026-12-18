import {
  Bytes,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore'
import { db } from '@/firebase'
import { loadSettings, notify } from '@/services/notify'
import { colomboYear } from '@/services/transfers'
import type { Actor, ApproverStamp, Bill, BillFile, BillStockLine } from '@/shared/types'

/** `BILL-2026-0003` */
export const billNumber = (year: number, n: number) => `BILL-${year}-${String(n).padStart(4, '0')}`

export const MAX_FILE_BYTES = 10 * 1024 * 1024
export const FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
/** Firestore docs are capped at 1 MiB; bill files are stored in chunks below that. */
export const CHUNK_BYTES = 900_000

export interface BillInput {
  supplier: { id: string; name: string }
  supplierBillNo: string
  billDate: string
  amount: number
  narration: string
  linkedAssetIds: string[]
  linkedStockLines: BillStockLine[]
}

export const stockKey = (l: Pick<BillStockLine, 'categoryId' | 'locationId'>) =>
  `${l.categoryId}_${l.locationId}`

/** Same category at the same location on one bill becomes one line. */
export function mergeStockLines(lines: BillStockLine[]): BillStockLine[] {
  const m = new Map<string, BillStockLine>()
  for (const l of lines) {
    const k = stockKey(l)
    const prev = m.get(k)
    m.set(k, prev ? { ...prev, quantity: prev.quantity + l.quantity } : { ...l })
  }
  return [...m.values()]
}

export function validateBill(b: BillInput, file?: File | null): string | null {
  if (!b.supplier.id) return 'Choose the supplier.'
  if (!b.supplierBillNo.trim()) return "Enter the supplier's bill number."
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.billDate)) return 'Enter the bill date.'
  if (!(b.amount >= 0)) return 'Enter the bill amount.'
  if (b.linkedStockLines.some((l) => !Number.isInteger(l.quantity) || l.quantity < 1))
    return 'Stock quantities must be whole numbers of at least 1.'
  if (file) {
    if (!FILE_TYPES.includes(file.type))
      return 'The file must be a PDF or an image (JPG, PNG, WebP).'
    if (file.size > MAX_FILE_BYTES) return 'The file is larger than 10 MB.'
  }
  return null
}

export const chunkCount = (size: number) => Math.max(1, Math.ceil(size / CHUNK_BYTES))

const fields = (b: BillInput) => {
  const lines = mergeStockLines(b.linkedStockLines)
  return {
    supplierId: b.supplier.id,
    supplierName: b.supplier.name,
    supplierBillNo: b.supplierBillNo.trim(),
    billDate: b.billDate,
    amount: Number(b.amount),
    narration: b.narration.trim(),
    linkedAssetIds: [...new Set(b.linkedAssetIds)],
    linkedStockLines: lines,
    stockKeys: Object.fromEntries(lines.map((l) => [stockKey(l), l.quantity])),
  }
}
const fileMeta = (f: File): BillFile => ({
  name: f.name.slice(0, 200),
  type: f.type,
  size: f.size,
  chunks: chunkCount(f.size),
})

async function uploadChunks(billId: string, f: File) {
  const bytes = new Uint8Array(await f.arrayBuffer())
  for (let i = 0; i * CHUNK_BYTES < bytes.length || i === 0; i++)
    await setDoc(doc(db, 'bills', billId, 'chunks', String(i)), {
      data: Bytes.fromUint8Array(bytes.subarray(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES)),
    })
}

/** Bills with the same supplier bill number (to warn about duplicates). */
export async function findDuplicates(
  supplierId: string,
  supplierBillNo: string,
  exceptId?: string,
) {
  const s = await getDocs(
    query(
      collection(db, 'bills'),
      where('supplierId', '==', supplierId),
      where('supplierBillNo', '==', supplierBillNo.trim()),
    ),
  )
  return s.docs
    .filter((d) => d.id !== exceptId && (d.data() as Bill).status !== 'withdrawn')
    .map((d) => (d.data() as Bill).billNo)
}

/** BILL-YYYY-NNNN, the bill doc (pending approval), then the file in chunks. */
export async function createBill(b: BillInput, file: File | null, by: Actor) {
  const err = validateBill(b, file)
  if (err) throw new Error(err)
  const settings = await loadSettings()
  const year = colomboYear(new Date())
  const res = await runTransaction(db, async (tx) => {
    const counterRef = doc(db, 'counters', `bill-${year}`)
    const counter = await tx.get(counterRef)
    const n = ((counter.data()?.value as number | undefined) ?? 0) + 1
    const billNo = billNumber(year, n)
    const ref = doc(collection(db, 'bills'))
    const now = serverTimestamp()
    tx.set(counterRef, { value: n })
    tx.set(ref, {
      billNo,
      ...fields(b),
      file: file ? fileMeta(file) : null,
      status: 'pending_approval',
      approval: null,
      rejection: null,
      decisionCount: 0,
      createdBy: by,
      createdAt: now,
      updatedBy: by,
      updatedAt: now,
    })
    notify(
      tx,
      settings,
      {
        event: 'bill_uploaded',
        title: `${billNo}: ${b.supplier.name}, LKR ${Number(b.amount).toLocaleString('en-LK')}`,
        body: `Supplier bill ${b.supplierBillNo.trim()} dated ${b.billDate} needs approval.`,
        link: `/bills/${ref.id}`,
        locationIds: [],
      },
      by,
    )
    return { id: ref.id, billNo }
  })
  if (file) await uploadChunks(res.id, file)
  return res
}

/**
 * Uploader edits a pending bill, or fixes and resubmits a rejected one (status back to pending).
 * `file`: undefined keeps the current file, null removes it, a File replaces it.
 */
export async function updateBill(
  bill: Bill & { id: string },
  b: BillInput,
  file: File | null | undefined,
  by: Actor,
) {
  const err = validateBill(b, file)
  if (err) throw new Error(err)
  const resubmit = bill.status === 'rejected'
  const settings = resubmit ? await loadSettings() : null
  const ref = doc(db, 'bills', bill.id)
  if (file !== undefined && bill.file)
    for (let i = 0; i < bill.file.chunks; i++)
      await deleteDoc(doc(db, 'bills', bill.id, 'chunks', String(i)))
  await runTransaction(db, async (tx) => {
    const cur = (await tx.get(ref)).data() as Bill | undefined
    if (!cur || !['pending_approval', 'rejected'].includes(cur.status))
      throw new Error('This bill can no longer be changed.')
    tx.update(ref, {
      ...fields(b),
      ...(file !== undefined ? { file: file ? fileMeta(file) : null } : {}),
      status: 'pending_approval',
      ...(resubmit ? { rejection: null } : {}),
      updatedBy: by,
      updatedAt: serverTimestamp(),
    })
    if (settings)
      notify(
        tx,
        settings,
        {
          event: 'bill_uploaded',
          title: `${bill.billNo} resubmitted: ${b.supplier.name}`,
          body: `Corrected after rejection: ${bill.rejection?.reason ?? ''}`,
          link: `/bills/${bill.id}`,
          locationIds: [],
        },
        by,
      )
  })
  if (file) await uploadChunks(bill.id, file)
}

/** Links items to a pending bill (e.g. right after adding them from the bill). */
export async function linkToBill(
  billId: string,
  add: { assetIds?: string[]; stockLines?: BillStockLine[] },
  by: Actor,
) {
  const ref = doc(db, 'bills', billId)
  await runTransaction(db, async (tx) => {
    const b = (await tx.get(ref)).data() as Bill | undefined
    if (!b || !['pending_approval', 'rejected'].includes(b.status))
      throw new Error('Items can only be linked while the bill is pending.')
    const lines = mergeStockLines([...b.linkedStockLines, ...(add.stockLines ?? [])])
    tx.update(ref, {
      linkedAssetIds: [...new Set([...b.linkedAssetIds, ...(add.assetIds ?? [])])],
      linkedStockLines: lines,
      stockKeys: Object.fromEntries(lines.map((l) => [stockKey(l), l.quantity])),
      updatedBy: by,
      updatedAt: serverTimestamp(),
    })
  })
}

export async function withdrawBill(bill: Bill & { id: string }, by: Actor) {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'bills', bill.id)
    const cur = (await tx.get(ref)).data() as Bill | undefined
    if (!cur || !['pending_approval', 'rejected'].includes(cur.status))
      throw new Error('This bill can no longer be withdrawn.')
    tx.update(ref, { status: 'withdrawn', updatedBy: by, updatedAt: serverTimestamp() })
  })
}

const plain = ({ designation: _d, ...a }: ApproverStamp): Actor => a

/**
 * Approver approves (with an optional note) or rejects (reason required). Approval also writes a
 * "Purchased from … approved by …" line into every linked item's history.
 */
export async function decideBill(
  billId: string,
  decision: 'approved' | 'rejected',
  note: string,
  approver: ApproverStamp,
) {
  if (decision === 'rejected' && !note.trim()) throw new Error('Give a reason for rejecting.')
  const settings = await loadSettings()
  const by = plain(approver)
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'bills', billId)
    const b = (await tx.get(ref)).data() as Bill | undefined
    if (!b) throw new Error('Bill not found.')
    if (b.status !== 'pending_approval') throw new Error('This bill is no longer pending.')
    const now = serverTimestamp()
    const n = b.decisionCount + 1
    const stamp = { by: approver, at: now }
    tx.update(ref, {
      status: decision,
      ...(decision === 'approved'
        ? { approval: { ...stamp, note: note.trim() } }
        : { rejection: { ...stamp, reason: note.trim() } }),
      decisionCount: n,
      updatedBy: by,
      updatedAt: now,
    })
    tx.set(doc(db, 'bills', billId, 'decisions', String(n)), {
      status: decision,
      by: approver,
      at: now,
      note: note.trim(),
    })
    if (decision === 'approved') {
      const entry = {
        type: 'bill',
        at: now,
        by,
        billId,
        billNo: b.billNo,
        supplierName: b.supplierName,
        approvedBy: approver.name,
        approverDesignation: approver.designation,
      }
      for (const a of b.linkedAssetIds) tx.set(doc(db, 'assets', a, 'history', billId), entry)
      for (const l of b.linkedStockLines)
        tx.set(doc(db, 'categories', l.categoryId, 'history', `${billId}_${l.locationId}`), {
          ...entry,
          quantity: l.quantity,
          categoryLabel: l.label,
          locationName: l.locationName,
          locationIds: [l.locationId],
        })
    }
    notify(
      tx,
      settings,
      {
        event: 'bill_decided',
        title: `${b.billNo} ${decision} by ${approver.name}`,
        body:
          decision === 'approved' ? `${b.supplierName}. ${note.trim()}` : `Reason: ${note.trim()}`,
        link: `/bills/${billId}`,
        locationIds: [],
        requesterId: b.createdBy.id,
      },
      by,
    )
  })
}

/** Reassembles the bill file from its chunks. */
export async function readBillFile(billId: string, file: BillFile): Promise<Blob> {
  const parts = await Promise.all(
    Array.from({ length: file.chunks }, (_, i) =>
      getDoc(doc(db, 'bills', billId, 'chunks', String(i))),
    ),
  )
  if (parts.some((p) => !p.exists()))
    throw new Error('The file upload did not finish. Ask the uploader to attach it again.')
  return new Blob(
    parts.map((p) => (p.data()!.data as Bytes).toUint8Array() as BlobPart),
    { type: file.type },
  )
}
