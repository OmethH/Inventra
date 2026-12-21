import type { AppNotification, NotificationSettings, UserProfile } from '../src/shared/types'

type User = Pick<UserProfile, 'email' | 'roles' | 'locationIds' | 'active'> & { id: string }

/**
 * Email addresses for one notification: active users the audience names (same matching as the
 * in-app bell: user id, role, or a location they manage), plus the event's extra addresses from
 * Settings → Notifications. The person who caused it is left out. Reserved `.test` addresses
 * (the dev project's demo users) are skipped: they can never be delivered.
 */
export function recipientsFor(
  n: Pick<AppNotification, 'event' | 'audience' | 'createdBy'>,
  users: User[],
  settings: Partial<NotificationSettings['events']>,
): string[] {
  const named = users.filter(
    (u) =>
      u.active &&
      u.id !== n.createdBy.id &&
      n.audience.some(
        (k) =>
          k === u.id ||
          u.roles.includes(k as never) ||
          (u.roles.includes('location_manager') && u.locationIds.includes(k)),
      ),
  )
  const all = [...named.map((u) => u.email), ...(settings[n.event]?.emails ?? [])]
  return [...new Set(all.map((e) => e.trim().toLowerCase()))].filter(
    (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && !e.endsWith('.test'),
  )
}

/** Plain-text email for a notification. */
export function emailFor(
  n: Pick<AppNotification, 'title' | 'body' | 'link' | 'createdBy'>,
  appUrl: string,
) {
  return {
    subject: n.title,
    text: [
      n.body,
      '',
      `By ${n.createdBy.name}.`,
      `Open in Inventra: ${appUrl.replace(/\/$/, '')}${n.link}`,
      '',
      '--',
      'Sent by Inventra, Power World equipment inventory. Who receives these is set under Settings → Notifications.',
    ].join('\n'),
  }
}
