import { describe, expect, it } from 'vitest'
import { emailFor, recipientsFor } from './mailer-lib'

const u = (id: string, roles: string[], locationIds: string[] = [], active = true) => ({
  id,
  email: `${id}@pw.lk`,
  roles: roles as never,
  locationIds,
  active,
})
const users = [
  u('sa', ['super_admin']),
  u('ad', ['admin']),
  u('ap', ['approver']),
  u('m1', ['location_manager'], ['b1']),
  u('m2', ['location_manager'], ['b2']),
  u('te', ['technician'], ['b1']),
  u('old', ['admin'], [], false),
]
const by = { id: 'ad', name: 'Kasun', role: 'admin' as const }

describe('mail recipients', () => {
  it('matches roles, managed locations and user ids; skips the actor and inactive users', () => {
    const r = recipientsFor(
      { event: 'transfer_created', audience: ['admin', 'super_admin', 'b1'], createdBy: by },
      users,
      {},
    )
    expect(r.sort()).toEqual(['m1@pw.lk', 'sa@pw.lk'])
  })
  it('a technician is not a manager of their location', () => {
    expect(
      recipientsFor(
        { event: 'job_assigned', audience: ['b1', 'te'], createdBy: by },
        users,
        {},
      ).sort(),
    ).toEqual(['m1@pw.lk', 'te@pw.lk'])
  })
  it('adds the event extra addresses, de-duplicated, and drops .test and invalid ones', () => {
    const r = recipientsFor(
      { event: 'bill_uploaded', audience: ['approver'], createdBy: by },
      users,
      {
        bill_uploaded: {
          recipients: ['approver'],
          emails: [' AP@pw.lk', 'finance@pw.lk', 'demo@pw.test', 'nope'],
        },
      },
    )
    expect(r.sort()).toEqual(['ap@pw.lk', 'finance@pw.lk'])
  })
  it('builds a plain email with a link into the app', () => {
    const e = emailFor(
      {
        title: 'TRF-2026-0001 created',
        body: 'Branch 1 → Branch 3',
        link: '/transfers?open=x',
        createdBy: by,
      },
      'https://app.example/',
    )
    expect(e.subject).toBe('TRF-2026-0001 created')
    expect(e.text).toContain('Open in Inventra: https://app.example/transfers?open=x')
  })
})
