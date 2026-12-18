import { describe, expect, it } from 'vitest'
import { ageDays, downtimeDays, jobNumber, nextMoves, repairerLabel, validateReport } from './jobs'

const admin = { uid: 'a', roles: ['admin' as const], locationIds: [] }
const tech = { uid: 't', roles: ['technician' as const], locationIds: [] }
const mgr = { uid: 'm', roles: ['location_manager' as const], locationIds: ['b1'] }
const job = (status: string, assigneeId: string | null = 't') =>
  ({ status, assigneeId, locationId: 'b1' }) as Parameters<typeof nextMoves>[0]
const ts = (iso: string) => ({ toDate: () => new Date(iso) })

describe('jobs', () => {
  it('numbers jobs', () => expect(jobNumber(2026, 7)).toBe('JOB-2026-0007'))

  it('allows only the documented moves per role', () => {
    expect(nextMoves(job('reported', null), admin)).toEqual(['assigned', 'cancelled'])
    expect(nextMoves(job('reported', null), mgr)).toEqual([])
    expect(nextMoves(job('assigned'), tech)).toEqual(['in_progress'])
    expect(nextMoves(job('assigned'), { ...tech, uid: 'other' })).toEqual([])
    expect(nextMoves(job('in_progress'), tech)).toEqual(['waiting_for_parts', 'completed'])
    expect(nextMoves(job('waiting_for_parts'), tech)).toEqual(['in_progress', 'completed'])
    expect(nextMoves(job('completed'), tech)).toEqual([])
    expect(nextMoves(job('completed'), mgr)).toEqual(['closed'])
    expect(nextMoves(job('completed'), { ...mgr, locationIds: ['b2'] })).toEqual([])
    expect(nextMoves(job('closed'), admin)).toEqual([])
    expect(nextMoves(job('cancelled'), admin)).toEqual([])
  })

  it('labels the repairer', () => {
    expect(repairerLabel({ userId: 'u', name: 'Nimal', company: 'Fitness Tech Services' })).toBe(
      'Nimal (Fitness Tech Services)',
    )
    expect(repairerLabel({ userId: null, name: 'ABC Repairs', company: 'ABC Repairs' })).toBe(
      'ABC Repairs',
    )
    expect(repairerLabel({ userId: 'u', name: 'Nimal', company: null })).toBe('Nimal')
  })

  it('counts overlapping downtime once and open jobs up to now', () => {
    const now = new Date('2026-12-20T00:00:00Z')
    expect(
      downtimeDays(
        [
          {
            outOfService: true,
            createdAt: ts('2026-12-01T00:00:00Z'),
            closedAt: ts('2026-12-04T00:00:00Z'),
          },
          {
            outOfService: true,
            createdAt: ts('2026-12-03T00:00:00Z'),
            closedAt: ts('2026-12-05T12:00:00Z'),
          },
          { outOfService: false, createdAt: ts('2026-12-10T00:00:00Z'), closedAt: null },
          { outOfService: true, createdAt: ts('2026-12-18T00:00:00Z'), closedAt: null },
        ],
        now,
      ),
    ).toBe(6.5)
    expect(ageDays({ createdAt: ts('2026-12-18T01:00:00Z'), closedAt: null }, now)).toBe(1)
  })

  it('validates reports', () => {
    const base = {
      location: { id: 'b1', name: 'Branch 1' },
      itemTypeId: 'mr',
      itemLabel: 'Mirror',
      problem: 'Cracked',
      priority: 'normal' as const,
      outOfService: false,
    }
    expect(validateReport({ ...base, stock: { categoryId: 'c', quantity: 1 } })).toBeNull()
    expect(validateReport(base)).toBe('Choose the item.')
    expect(validateReport({ ...base, stock: { categoryId: 'c', quantity: 0 } })).toMatch(
      /whole number/,
    )
    expect(validateReport({ ...base, asset: { id: 'x' }, problem: ' ' })).toBe(
      'Describe the problem.',
    )
  })
})
