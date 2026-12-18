import { describe, expect, it } from 'vitest'
import { ageYears, countBy, repairCosts, shouldReplace } from './reports'

describe('reports', () => {
  it('sums closed repair costs per asset', () => {
    const m = repairCosts([
      { assetId: 'a', status: 'closed', cost: 1000 },
      { assetId: 'a', status: 'closed', cost: 500 },
      { assetId: 'a', status: 'completed', cost: 9999 }, // not closed yet
      { assetId: 'b', status: 'closed', cost: null },
      { assetId: null, status: 'closed', cost: 700 }, // stock job
    ])
    expect(m.get('a')).toBe(1500)
    expect(m.has('b')).toBe(false)
  })
  it('counts whole years of age', () => {
    expect(ageYears('2025-01-15', '2026-01-14')).toBe(0)
    expect(ageYears('2025-01-15', '2026-01-15')).toBe(1)
    expect(ageYears(null, '2026-01-15')).toBeNull()
  })
  it('flags repair over the threshold', () => {
    expect(shouldReplace({ purchaseCost: 100_000 }, 50_001, 50)).toBe(true)
    expect(shouldReplace({ purchaseCost: 100_000 }, 50_000, 50)).toBe(false)
    expect(shouldReplace({ purchaseCost: null }, 1e9, 50)).toBe(false)
  })
  it('counts by key, biggest first', () => {
    expect(countBy(['x', 'y', 'y'], (s) => s)).toEqual([
      { label: 'y', n: 2 },
      { label: 'x', n: 1 },
    ])
  })
})
