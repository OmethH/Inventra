import { describe, expect, it } from 'vitest'
import { ageYears, bucketCounts, countBy, repairCosts, shouldReplace } from './reports'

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

  it('buckets dates by day and by week, ending today', () => {
    const today = '2026-12-22'
    const daily = bucketCounts(
      ['2026-12-22', '2026-12-22', '2026-12-16', '2026-12-15', '2026-12-23'],
      today,
      7,
      1,
    )
    expect(daily.map((b) => b.start)).toEqual([
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
    ])
    expect(daily.map((b) => b.count)).toEqual([1, 0, 0, 0, 0, 0, 2])
    const weekly = bucketCounts(
      ['2026-12-22', '2026-12-16', '2026-12-15', '2026-12-09'],
      today,
      2,
      7,
    )
    expect(weekly).toEqual([
      { start: '2026-12-09', count: 2 },
      { start: '2026-12-16', count: 2 },
    ])
  })
})
