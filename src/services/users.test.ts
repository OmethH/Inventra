import { describe, expect, it } from 'vitest'
import { managerChanges } from './users'

const mgr = (...locationIds: string[]) => ({ roles: ['location_manager' as const], locationIds })

describe('managerChanges', () => {
  it('adds a new manager to their locations', () => {
    expect(managerChanges(null, mgr('b1', 'b2'))).toEqual({ add: ['b1', 'b2'], remove: [] })
  })
  it('diffs location changes', () => {
    expect(managerChanges(mgr('b1', 'b2'), mgr('b2', 'b3'))).toEqual({
      add: ['b3'],
      remove: ['b1'],
    })
  })
  it('removes all when the manager role is dropped', () => {
    expect(managerChanges(mgr('b1'), { roles: ['technician'], locationIds: ['b1'] })).toEqual({
      add: [],
      remove: ['b1'],
    })
  })
  it('ignores locations on non-managers', () => {
    expect(managerChanges(null, { roles: ['admin'], locationIds: ['b1'] })).toEqual({
      add: [],
      remove: [],
    })
  })
})
