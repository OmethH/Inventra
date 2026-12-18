import { collection, getDocs, query, where } from 'firebase/firestore'
import { db } from '@/firebase'
import { moveJob, reportJob } from '@/services/jobs'
import { addDays, isoDate } from '@/shared/format'
import type { Actor, Asset, Job, MaintenancePlan } from '@/shared/types'

export type PlanRow = MaintenancePlan & { id: string }

/** `iso` plus an interval. Months keep the day of month, clamped to the month's end (31 Jan + 1 month = 28/29 Feb). */
export function addInterval(iso: string, every: number, unit: 'days' | 'months') {
  if (unit === 'days') return addDays(iso, every)
  const [y, m, d] = iso.split('-').map(Number)
  const total = y * 12 + (m - 1) + every
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate()
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`
}

type PmJob = Pick<Job, 'status' | 'closedAt'> & { maintenance?: Job['maintenance'] }

/**
 * When a plan is next due on one machine, from that machine's jobs for the plan.
 * The cadence runs from the later of the last due date and the day the last job was closed,
 * so a late service does not leave a backlog of overdue jobs. An open job means "due, in hand".
 */
export function nextDue(
  plan: Pick<MaintenancePlan, 'every' | 'unit' | 'startDate'>,
  jobs: PmJob[],
) {
  const mine = jobs.filter((j) => j.maintenance)
  const open = mine.find((j) => !['closed', 'cancelled'].includes(j.status))
  if (open) return { date: open.maintenance!.dueDate, open: true }
  if (!mine.length) return { date: plan.startDate, open: false }
  const last = mine
    .map((j) => {
      const done = j.closedAt ? isoDate(j.closedAt.toDate()) : ''
      return done > j.maintenance!.dueDate ? done : j.maintenance!.dueDate
    })
    .sort()
    .at(-1)!
  return { date: addInterval(last, plan.every, plan.unit), open: false }
}

/** Machines a plan covers (not disposed of). */
export const planAssets = <A extends Pick<Asset, 'itemTypeId' | 'status'> & { id: string }>(
  p: Pick<MaintenancePlan, 'assetId' | 'itemTypeId'>,
  assets: A[],
) =>
  assets.filter(
    (a) =>
      (p.assetId ? a.id === p.assetId : a.itemTypeId === p.itemTypeId) &&
      !['scrapped', 'sold'].includes(a.status),
  )

/** Fixed job id per plan, machine and due date: makes creating a due job idempotent. */
export const pmJobId = (planId: string, assetId: string, dueDate: string) =>
  `pm_${planId}_${assetId}_${dueDate}`

/**
 * Creates every maintenance job that is due today or earlier and not yet created, and assigns it
 * to the plan's default technician or supplier. Runs in the browser (no Cloud Functions): the app
 * calls it once a day when an admin signs in, and from the Maintenance page.
 * ponytail: reads all active plans, machines and the plans' jobs; fine for hundreds of machines.
 */
export async function createDueJobs(by: Actor, today = isoDate()) {
  const plans = (
    await getDocs(query(collection(db, 'maintenancePlans'), where('active', '==', true)))
  ).docs.map((d) => ({ id: d.id, ...(d.data() as MaintenancePlan) }))
  if (!plans.length) return 0
  const assets = (await getDocs(collection(db, 'assets'))).docs.map((d) => ({
    id: d.id,
    ...(d.data() as Asset),
  }))
  let created = 0
  for (const p of plans) {
    const jobs = (
      await getDocs(query(collection(db, 'jobs'), where('maintenance.planId', '==', p.id)))
    ).docs.map((d) => d.data() as Job)
    for (const a of planAssets(p, assets)) {
      const due = nextDue(
        p,
        jobs.filter((j) => j.assetId === a.id),
      )
      if (due.open || due.date > today) continue
      const r = await reportJob(
        {
          id: pmJobId(p.id, a.id, due.date),
          location: { id: a.locationId, name: a.locationName },
          itemTypeId: a.itemTypeId,
          itemLabel: `${a.assetTag} ${a.name}`,
          asset: { id: a.id },
          problem: `Preventive maintenance: ${p.task}${p.checklist.length ? '\n- ' + p.checklist.join('\n- ') : ''}`,
          priority: 'normal',
          outOfService: false,
          maintenance: { planId: p.id, task: p.task, checklist: p.checklist, dueDate: due.date },
        },
        by,
      )
      if (!r.created) continue
      created++
      if (p.assignee)
        await moveJob(
          r.id,
          'reported',
          'assigned',
          {
            note: 'Default assignee from the maintenance plan',
            assignedTo: p.assignee,
            supplierId: p.supplierId,
          },
          by,
        )
    }
  }
  return created
}

/** Once per day per browser, for admins. Safe to overlap: job ids are fixed per due date. */
export async function createDueJobsDaily(by: Actor) {
  const key = `inventra.pm.${by.id}`
  const today = isoDate()
  if (localStorage.getItem(key) === today) return 0
  const n = await createDueJobs(by, today)
  // Marked only once finished: a run cut short (tab closed, page reloaded) is retried next visit.
  localStorage.setItem(key, today)
  return n
}

export function validatePlan(
  p: Pick<MaintenancePlan, 'task' | 'itemTypeId' | 'assetId' | 'every' | 'startDate'>,
) {
  if (!p.task.trim()) return 'Name the task.'
  if (!p.itemTypeId === !p.assetId) return 'Choose an item type or one machine.'
  if (!Number.isInteger(p.every) || p.every < 1 || p.every > 1000)
    return 'Interval must be a whole number of at least 1.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.startDate)) return 'Choose the first due date.'
  return null
}
