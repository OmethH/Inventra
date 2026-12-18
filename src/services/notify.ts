import { collection, doc, getDoc, serverTimestamp, type Transaction } from 'firebase/firestore'
import { db } from '@/firebase'
import {
  SCRAP_ID,
  type Actor,
  type NotificationSettings,
  type NotifyEvent,
  type NotifyRecipient,
} from '@/shared/types'

/**
 * NotificationService. Today one channel: in-app notifications, written in the same transaction as
 * the action that raised them (so there is nothing to retry and nothing is sent twice).
 * ponytail: email/SMS/WhatsApp need a server (Cloud Functions on the Blaze plan, or the "Trigger
 * Email" extension). Add a channel that reads new notifications docs then; the call sites stay as is.
 */
export const DEFAULT_SETTINGS: NotificationSettings = {
  events: {
    transfer_created: { recipients: ['admin', 'location_manager'], emails: [] },
    job_reported: { recipients: ['admin'], emails: [] },
    job_assigned: { recipients: ['technician', 'location_manager'], emails: [] },
    job_closed: { recipients: ['location_manager'], emails: [] },
    bill_uploaded: { recipients: ['approver'], emails: [] },
    bill_decided: { recipients: ['requester'], emails: [] },
    disposal_requested: { recipients: ['approver'], emails: [] },
    disposal_decided: { recipients: ['requester'], emails: [] },
    stock_check_submitted: { recipients: ['admin'], emails: [] },
    transfer_received: { recipients: ['admin', 'location_manager'], emails: [] },
  },
}
export const EVENT_LABELS: Record<NotifyEvent, string> = {
  transfer_created: 'Transfer created',
  job_reported: 'Repair job reported',
  job_assigned: 'Job assigned',
  job_closed: 'Job closed',
  bill_uploaded: 'Bill uploaded',
  bill_decided: 'Bill approved or rejected',
  disposal_requested: 'Disposal requested',
  disposal_decided: 'Disposal approved or rejected',
  stock_check_submitted: 'Stock check submitted for review',
  transfer_received: 'Transfer received (two-step)',
}
export const RECIPIENT_LABELS: Record<NotifyRecipient, string> = {
  admin: 'Admins',
  approver: 'Approvers',
  location_manager: 'Managers of the locations involved',
  technician: 'The assigned technician',
  requester: 'Who uploaded / requested it',
}

export async function loadSettings(): Promise<NotificationSettings> {
  const s = await getDoc(doc(db, 'settings', 'notifications'))
  const events = (s.data()?.events ?? {}) as Partial<NotificationSettings['events']>
  return { events: { ...DEFAULT_SETTINGS.events, ...events } }
}

/** Audience keys: role names, user ids, location ids (= managers of that location). Max 30. */
export function audienceFor(
  recipients: NotifyRecipient[],
  ctx: { locationIds: string[]; assigneeId?: string | null; requesterId?: string | null },
): string[] {
  const keys = recipients.flatMap((r) => {
    if (r === 'admin') return ['admin', 'super_admin']
    if (r === 'approver') return ['approver']
    if (r === 'location_manager') return ctx.locationIds.filter((l) => l !== SCRAP_ID)
    if (r === 'requester') return ctx.requesterId ? [ctx.requesterId] : []
    return ctx.assigneeId ? [ctx.assigneeId] : []
  })
  return [...new Set(keys)].slice(0, 30)
}

/** The keys a user matches; the bell queries with these (rules compute the same list). */
export const myAudience = (uid: string, roles: string[], locationIds: string[]) => [
  uid,
  ...roles,
  ...(roles.includes('location_manager') ? locationIds : []),
]

export interface NotifyInput {
  event: NotifyEvent
  title: string
  body: string
  link: string
  locationIds: string[]
  assigneeId?: string | null
  requesterId?: string | null
}

/** Queues the in-app notification inside the caller's transaction. No recipients → nothing written. */
export function notify(tx: Transaction, settings: NotificationSettings, n: NotifyInput, by: Actor) {
  const audience = audienceFor(settings.events[n.event].recipients, n)
  if (!audience.length) return
  tx.set(doc(collection(db, 'notifications')), {
    event: n.event,
    title: n.title.slice(0, 200),
    body: n.body.slice(0, 1000),
    link: n.link,
    audience,
    createdBy: by,
    createdAt: serverTimestamp(),
  })
}
