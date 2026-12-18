import { describe, expect, it } from 'vitest'
import { addInterval, nextDue, planAssets, pmJobId, validatePlan } from './maintenance'

const at = (iso: string) => ({ toDate: () => new Date(iso + 'T06:00:00Z') })
const plan = { every: 3, unit: 'months' as const, startDate: '2026-01-31' }
const job = (dueDate: string, status: string, closed?: string) => ({
  status: status as 'closed',
  closedAt: closed ? at(closed) : null,
  maintenance: { planId: 'p', task: 't', checklist: [], dueDate },
})

describe('maintenance schedule', () => {
  it('adds months, clamping to the month end', () => {
    expect(addInterval('2026-01-31', 1, 'months')).toBe('2026-02-28')
    expect(addInterval('2026-11-15', 3, 'months')).toBe('2027-02-15')
    expect(addInterval('2026-12-30', 5, 'days')).toBe('2027-01-04')
  })
  it('is first due on the start date', () => {
    expect(nextDue(plan, [])).toEqual({ date: '2026-01-31', open: false })
  })
  it('an open job is the current due date', () => {
    expect(nextDue(plan, [job('2026-01-31', 'assigned')])).toEqual({
      date: '2026-01-31',
      open: true,
    })
  })
  it('runs from the due date when done on time', () => {
    expect(nextDue(plan, [job('2026-01-31', 'closed', '2026-01-30')]).date).toBe('2026-04-30')
  })
  it('runs from the close date when done late, so no backlog builds up', () => {
    expect(nextDue(plan, [job('2026-01-31', 'closed', '2026-03-10')]).date).toBe('2026-06-10')
  })
  it('a cancelled job counts as handled', () => {
    expect(nextDue(plan, [job('2026-01-31', 'cancelled', '2026-01-31')]).date).toBe('2026-04-30')
  })
  it('covers a type or one machine, never disposed ones', () => {
    const assets = [
      { id: 'a', itemTypeId: 'tm', status: 'in_use' as const },
      { id: 'b', itemTypeId: 'tm', status: 'sold' as const },
      { id: 'c', itemTypeId: 'el', status: 'in_use' as const },
    ]
    expect(planAssets({ itemTypeId: 'tm', assetId: null }, assets).map((a) => a.id)).toEqual(['a'])
    expect(planAssets({ itemTypeId: null, assetId: 'c' }, assets).map((a) => a.id)).toEqual(['c'])
  })
  it('job ids are fixed per plan, machine and date', () => {
    expect(pmJobId('p1', 'a1', '2026-01-31')).toBe('pm_p1_a1_2026-01-31')
  })
  it('validates plans', () => {
    const ok = {
      task: 'Belt check',
      itemTypeId: 'tm',
      assetId: null,
      every: 3,
      startDate: '2026-01-01',
    }
    expect(validatePlan(ok)).toBeNull()
    expect(validatePlan({ ...ok, assetId: 'x' })).toMatch(/item type or one machine/)
    expect(validatePlan({ ...ok, every: 0 })).toMatch(/Interval/)
  })
})
