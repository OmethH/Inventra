import { describe, expect, it } from 'vitest'
import { checkNumber, differences, validateCounts } from './stockChecks'
import { historyText } from '@/shared/format'
import type { HistoryEntry } from '@/shared/types'

const cat = (label: string) => ({ label, itemTypeId: 't', itemTypeName: 'X', categoryName: label })
const base = {
  expected: { d10: 20, d12: 8 },
  categories: {
    d10: cat('Dumbbell 10 kg'),
    d12: cat('Dumbbell 12 kg'),
    k8: cat('Kettlebell 8 kg'),
  },
  assets: {
    a1: { tag: 'PW-TM-0001', name: 'Treadmill', status: 'in_use' as const },
    a2: { tag: 'PW-TM-0002', name: 'Treadmill', status: 'missing' as const },
    a3: { tag: 'PW-TM-0003', name: 'Treadmill', status: 'in_use' as const },
  },
  counted: { d10: 18, d12: 8, k8: 2 },
  assetResults: { a1: 'missing' as const, a2: 'present' as const, a3: 'damaged' as const },
  notes: { d10: 'two found broken' },
}

describe('stock checks', () => {
  it('numbers checks', () => expect(checkNumber(2026, 4)).toBe('SC-2026-0004'))

  it('lists differences, including categories found that were not expected', () => {
    const d = differences(base)
    expect(d.categories.map((l) => [l.label, l.expected, l.counted, l.delta])).toEqual([
      ['Dumbbell 10 kg', 20, 18, -2],
      ['Dumbbell 12 kg', 8, 8, 0],
      ['Kettlebell 8 kg', 0, 2, 2],
    ])
    expect(d.assets.map((a) => [a.tag, a.change])).toEqual([
      ['PW-TM-0001', 'missing'],
      ['PW-TM-0002', 'found'],
      ['PW-TM-0003', 'damaged'],
    ])
    expect(d.changed).toBe(5)
  })

  it('needs every line counted and every machine marked', () => {
    expect(validateCounts(base)).toBeNull()
    expect(validateCounts({ ...base, counted: { d10: 18 } })).toMatch(/Dumbbell 12 kg/)
    expect(validateCounts({ ...base, counted: { ...base.counted, d12: 1.5 } })).toMatch(/12 kg/)
    expect(validateCounts({ ...base, assetResults: { a1: 'present', a2: 'present' } })).toMatch(
      /PW-TM-0003/,
    )
  })

  it('writes the history line from the brief', () => {
    const h = {
      type: 'adjustment',
      source: 'stock_check',
      refId: 'x',
      refNo: 'SC-2026-0004',
      locationName: 'Branch 1',
      expected: 20,
      counted: 18,
      delta: -2,
      categoryLabel: 'Dumbbell 10 kg',
      reason: 'Two found broken.',
      at: { toDate: () => new Date('2026-12-11T05:15:00Z') },
      by: { id: 'u', name: 'Kasun', role: 'admin' },
    } as HistoryEntry
    expect(historyText(h)).toBe(
      '11 Dec 2026: Stock check SC-2026-0004 at Branch 1: Dumbbell 10 kg counted 18, expected 20, adjusted −2. Reason: Two found broken.',
    )
    expect(
      historyText({
        ...h,
        expected: undefined,
        counted: undefined,
        delta: undefined,
        result: 'missing',
        reason: '',
      } as HistoryEntry),
    ).toBe('11 Dec 2026: Stock check SC-2026-0004 at Branch 1: marked missing.')
  })
})
