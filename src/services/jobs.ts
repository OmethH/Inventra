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
import { colomboYear } from '@/services/transfers'
import {
  OPEN_JOB_STATUSES,
  type Actor,
  type Asset,
  type Assignee,
  type Job,
  type JobMaintenance,
  type JobPriority,
  type JobStatus,
  type Role,
  type Stock,
} from '@/shared/types'

/** `JOB-2026-0007` */
export const jobNumber = (year: number, n: number) => `JOB-${year}-${String(n).padStart(4, '0')}`

export interface JobUser {
  uid: string
  roles: Role[]
  locationIds: string[]
}
const isAdmin = (u: JobUser) => u.roles.includes('admin') || u.roles.includes('super_admin')

/**
 * The status changes this user may make now. Mirrors jobMove() in firestore.rules, which is what
 * actually enforces them.
 */
export function nextMoves(
  job: Pick<Job, 'status' | 'assigneeId' | 'locationId'>,
  u: JobUser,
): JobStatus[] {
  const admin = isAdmin(u)
  const worker = admin || (!!job.assigneeId && job.assigneeId === u.uid)
  const closer =
    admin || (u.roles.includes('location_manager') && u.locationIds.includes(job.locationId))
  const moves: Record<JobStatus, [JobStatus, boolean][]> = {
    reported: [
      ['assigned', admin],
      ['cancelled', admin],
    ],
    assigned: [
      ['assigned', admin],
      ['in_progress', worker],
      ['cancelled', admin],
    ],
    in_progress: [
      ['waiting_for_parts', worker],
      ['completed', worker],
    ],
    waiting_for_parts: [
      ['in_progress', worker],
      ['completed', worker],
    ],
    completed: [['closed', closer]],
    closed: [],
    cancelled: [],
  }
  return moves[job.status].filter(([, ok]) => ok).map(([to]) => to)
}

/** "Nimal (Fitness Tech Services)", or just the name. */
export const repairerLabel = (a: Assignee | null) =>
  !a ? '' : a.company && a.company !== a.name ? `${a.name} (${a.company})` : a.name

type Ts = { toDate(): Date }
const DAY = 86_400_000

/** Whole days a job has been open (to close/cancel, or now). */
export const ageDays = (j: { createdAt: Ts | null; closedAt: Ts | null }, now = new Date()) =>
  j.createdAt
    ? Math.max(
        0,
        Math.floor(
          ((j.closedAt?.toDate() ?? now).getTime() - j.createdAt.toDate().getTime()) / DAY,
        ),
      )
    : 0

/** Days out of service across jobs, overlapping jobs counted once. One decimal. */
export function downtimeDays(
  jobs: { outOfService: boolean; createdAt: Ts | null; closedAt: Ts | null }[],
  now = new Date(),
) {
  const spans = jobs
    .filter((j) => j.outOfService && j.createdAt)
    .map((j) => [j.createdAt!.toDate().getTime(), (j.closedAt?.toDate() ?? now).getTime()])
    .sort((a, b) => a[0] - b[0])
  let total = 0
  let end = -Infinity
  for (const [s, e] of spans) {
    if (e <= end) continue
    total += e - Math.max(s, end)
    end = e
  }
  return Math.round((total / DAY) * 10) / 10
}

export interface ReportInput {
  location: { id: string; name: string }
  itemTypeId: string
  itemLabel: string
  asset?: { id: string }
  stock?: { categoryId: string; quantity: number }
  problem: string
  priority: JobPriority
  outOfService: boolean
  /** Phase 4 D: a planned maintenance job, created under a fixed id so it is made only once. */
  maintenance?: JobMaintenance
  id?: string
}

export function validateReport(r: ReportInput): string | null {
  if (!r.location.id) return 'Choose the location.'
  if (!r.asset && !r.stock) return 'Choose the item.'
  if (r.stock && (!Number.isInteger(r.stock.quantity) || r.stock.quantity < 1))
    return 'How many are affected? Enter a whole number of at least 1.'
  if (!r.problem.trim()) return 'Describe the problem.'
  if (r.problem.length > 2000) return 'Keep the description under 2000 characters.'
  return null
}

/** Creates the job (JOB-YYYY-NNNN), its first log entry, and puts an out-of-service asset under repair. */
export async function reportJob(
  r: ReportInput,
  by: Actor,
): Promise<{ id: string; jobNo: string; created: boolean }> {
  const err = validateReport(r)
  if (err) throw new Error(err)
  const settings = await loadSettings()
  const year = colomboYear(new Date())
  return runTransaction(db, async (tx) => {
    const counterRef = doc(db, 'counters', `job-${year}`)
    const counter = await tx.get(counterRef)
    const ref = r.id ? doc(db, 'jobs', r.id) : doc(collection(db, 'jobs'))
    const existing = r.id ? await tx.get(ref) : null
    if (existing?.exists())
      return { id: ref.id, jobNo: (existing.data() as Job).jobNo, created: false }
    const assetSnap = r.asset ? await tx.get(doc(db, 'assets', r.asset.id)) : null
    if (r.stock) {
      const s = await tx.get(doc(db, 'stock', stockId(r.location.id, r.stock.categoryId)))
      const have = (s.data() as Stock | undefined)?.quantity ?? 0
      if (have < r.stock.quantity)
        throw new Error(`Only ${have} of this item at ${r.location.name}.`)
    }
    const asset = assetSnap?.data() as Asset | undefined
    if (assetSnap && !asset) throw new Error('Equipment not found.')
    if (asset && asset.locationId !== r.location.id)
      throw new Error(`This equipment is now at ${asset.locationName}.`)
    if (asset && ['scrapped', 'sold'].includes(asset.status))
      throw new Error('This equipment has been disposed of.')

    const n = ((counter.data()?.value as number | undefined) ?? 0) + 1
    const jobNo = jobNumber(year, n)
    const now = serverTimestamp()
    tx.set(counterRef, { value: n })
    tx.set(ref, {
      jobNo,
      kind: r.asset ? 'asset' : 'stock',
      assetId: r.asset?.id ?? null,
      categoryId: r.stock?.categoryId ?? null,
      quantity: r.stock?.quantity ?? null,
      itemTypeId: r.itemTypeId,
      itemLabel: r.itemLabel,
      locationId: r.location.id,
      locationName: r.location.name,
      problem: r.problem.trim(),
      priority: r.priority,
      outOfService: r.outOfService,
      status: 'reported',
      assignedTo: null,
      assigneeId: null,
      assignedAt: null,
      workDone: '',
      partsUsed: '',
      cost: null,
      completedAt: null,
      closedBy: null,
      closedAt: null,
      cancelReason: '',
      logCount: 1,
      supplierId: null,
      ...(r.maintenance ? { maintenance: r.maintenance } : {}),
      createdBy: by,
      createdAt: now,
      updatedBy: by,
      updatedAt: now,
    })
    tx.set(doc(db, 'jobs', ref.id, 'log', '1'), { status: 'reported', note: '', by, at: now })
    if (asset && r.outOfService && ['in_use', 'in_storage'].includes(asset.status))
      tx.update(assetSnap!.ref, {
        status: 'under_repair',
        lastJobId: ref.id,
        updatedBy: by,
        updatedAt: now,
      })
    notify(
      tx,
      settings,
      {
        event: 'job_reported',
        title: `${jobNo}: ${r.itemLabel} reported${r.priority === 'urgent' ? ' (urgent)' : ''}`,
        body: `${r.location.name}. ${r.problem.trim()}${r.outOfService ? ' Out of service.' : ''}`,
        link: `/jobs/${ref.id}`,
        locationIds: [r.location.id],
      },
      by,
    )
    return { id: ref.id, jobNo, created: true }
  })
}

export interface MoveInput {
  note?: string
  assignedTo?: Assignee
  /** External servicing supplier from the directory (Phase 3). */
  supplierId?: string | null
  workDone?: string
  partsUsed?: string
  cost?: number | null
  cancelReason?: string
}

/** One status change: job update + log entry (+ history, asset status and notification as needed). */
export async function moveJob(
  jobId: string,
  from: JobStatus,
  to: JobStatus,
  input: MoveInput,
  by: Actor,
) {
  const settings = await loadSettings()
  const ending = to === 'closed' || to === 'cancelled'
  // Another open out-of-service job on the same asset keeps it under repair.
  let othersOpen = false
  if (ending) {
    const jobRef = doc(db, 'jobs', jobId)
    const peek = await runTransaction(db, async (tx) => (await tx.get(jobRef)).data() as Job)
    if (peek.assetId) {
      const others = await getDocs(
        query(
          collection(db, 'jobs'),
          where('assetId', '==', peek.assetId),
          where('locationId', '==', peek.locationId),
        ),
      )
      othersOpen = others.docs.some(
        (d) =>
          d.id !== jobId &&
          (d.data() as Job).outOfService &&
          OPEN_JOB_STATUSES.includes((d.data() as Job).status),
      )
    }
  }
  return runTransaction(db, async (tx) => {
    const ref = doc(db, 'jobs', jobId)
    const snap = await tx.get(ref)
    const j = snap.data() as Job | undefined
    if (!j) throw new Error('Job not found.')
    if (j.status !== from)
      throw new Error(`This job is now ${j.status.replace(/_/g, ' ')}. Reload and try again.`)
    const assetSnap = ending && j.assetId ? await tx.get(doc(db, 'assets', j.assetId)) : null

    const now = serverTimestamp()
    const patch: Record<string, unknown> = {
      status: to,
      logCount: j.logCount + 1,
      updatedBy: by,
      updatedAt: now,
    }
    if (to === 'assigned') {
      const a = input.assignedTo
      if (!a?.name.trim()) throw new Error('Choose a technician or enter the service company.')
      patch.assignedTo = {
        userId: a.userId,
        name: a.name.trim(),
        company: a.company?.trim() || null,
      }
      patch.assigneeId = a.userId
      patch.assignedAt = now
      patch.supplierId = a.userId ? null : (input.supplierId ?? null)
    }
    if (['in_progress', 'waiting_for_parts', 'completed'].includes(to)) {
      patch.workDone = (input.workDone ?? j.workDone).trim()
      patch.partsUsed = (input.partsUsed ?? j.partsUsed).trim()
      const cost = input.cost === undefined ? j.cost : input.cost
      if (cost != null && !(cost >= 0)) throw new Error('Cost must be a positive amount.')
      patch.cost = cost
    }
    if (to === 'completed') {
      if (!patch.workDone) throw new Error('Describe the work done.')
      patch.completedAt = now
    }
    if (ending) {
      patch.closedBy = by
      patch.closedAt = now
    }
    if (to === 'cancelled') {
      if (!input.cancelReason?.trim()) throw new Error('Give a reason for cancelling.')
      patch.cancelReason = input.cancelReason.trim()
    }

    tx.update(ref, patch)
    tx.set(doc(db, 'jobs', jobId, 'log', String(j.logCount + 1)), {
      status: to,
      note: (input.note ?? (to === 'cancelled' ? input.cancelReason : '') ?? '').trim(),
      by,
      at: now,
    })
    if (to === 'closed') {
      const entry = {
        type: 'repair',
        at: now,
        by,
        jobId,
        jobNo: j.jobNo,
        repairer: repairerLabel(j.assignedTo),
        workDone: j.workDone,
        cost: j.cost,
      }
      if (j.kind === 'asset') tx.set(doc(db, 'assets', j.assetId!, 'history', jobId), entry)
      else
        tx.set(doc(db, 'categories', j.categoryId!, 'history', jobId), {
          ...entry,
          quantity: j.quantity,
          categoryLabel: j.itemLabel,
          locationIds: [j.locationId],
        })
    }
    const asset = assetSnap?.data() as Asset | undefined
    if (asset && j.outOfService && asset.status === 'under_repair' && !othersOpen)
      tx.update(assetSnap!.ref, {
        status: 'in_use',
        lastJobId: jobId,
        updatedBy: by,
        updatedAt: now,
      })

    const assignee = (patch.assignedTo as Assignee | undefined) ?? j.assignedTo
    if (to === 'assigned')
      notify(
        tx,
        settings,
        {
          event: 'job_assigned',
          title: `${j.jobNo} assigned to ${repairerLabel(assignee)}`,
          body: `${j.itemLabel} at ${j.locationName}: ${j.problem}`,
          link: `/jobs/${jobId}`,
          locationIds: [j.locationId],
          assigneeId: assignee?.userId ?? null,
        },
        by,
      )
    if (to === 'closed')
      notify(
        tx,
        settings,
        {
          event: 'job_closed',
          title: `${j.jobNo} closed: ${j.itemLabel}`,
          body: `Repaired by ${repairerLabel(j.assignedTo)}. ${j.workDone}`,
          link: `/jobs/${jobId}`,
          locationIds: [j.locationId],
        },
        by,
      )
  })
}
