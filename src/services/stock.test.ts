import { describe, expect, it } from 'vitest'
import { buildMatrix, isValidQuantity, stockId } from './stock'

const types = [
  { id: 'db', name: 'Dumbbell', trackingMode: 'quantity' },
  { id: 'tm', name: 'Treadmill', trackingMode: 'individual' },
]
const cat = (id: string, itemTypeId: string, name: string, sortOrder: number, active = true) => ({
  id,
  itemTypeId,
  name,
  sortOrder,
  active,
})

describe('buildMatrix', () => {
  it('puts categories down and locations across, ordered by type then sort order', () => {
    const rows = buildMatrix(
      types,
      [cat('db10', 'db', '10 kg', 1), cat('db5', 'db', '5 kg', 0)],
      [
        { categoryId: 'db10', locationId: 'b1', quantity: 6 },
        { categoryId: 'db10', locationId: 'b3', quantity: 4 },
      ],
    )
    expect(rows.map((r) => r.categoryName)).toEqual(['5 kg', '10 kg'])
    expect(rows[1]).toMatchObject({ qty: { b1: 6, b3: 4 }, total: 10 })
    expect(rows[0]).toMatchObject({ qty: {}, total: 0 })
  })

  it('handles a brand-new quantity type with no code change (kettlebells)', () => {
    const rows = buildMatrix(
      [...types, { id: 'kb', name: 'Kettlebell', trackingMode: 'quantity' }],
      ['8 kg', '12 kg', '16 kg'].map((n, i) => cat(`kb${i}`, 'kb', n, i)),
      [{ categoryId: 'kb1', locationId: 'b2', quantity: 3 }],
    )
    expect(rows.map((r) => `${r.typeName} ${r.categoryName}`)).toEqual([
      'Kettlebell 8 kg',
      'Kettlebell 12 kg',
      'Kettlebell 16 kg',
    ])
    expect(rows[1].qty.b2).toBe(3)
  })

  it('hides inactive categories unless they still hold stock', () => {
    const rows = buildMatrix(
      types,
      [cat('a', 'db', 'old empty', 0, false), cat('b', 'db', 'old with stock', 1, false)],
      [{ categoryId: 'b', locationId: 'b1', quantity: 2 }],
    )
    expect(rows.map((r) => r.categoryName)).toEqual(['old with stock'])
  })

  it('ignores categories of individual types', () => {
    expect(buildMatrix(types, [cat('x', 'tm', 'stray', 0)], [])).toEqual([])
  })
})

describe('stock helpers', () => {
  it('keys stock by location and category', () =>
    expect(stockId('b1', 'db-10kg')).toBe('b1_db-10kg'))
  it('accepts whole positive quantities only', () => {
    expect(isValidQuantity(3)).toBe(true)
    expect(isValidQuantity(0)).toBe(false)
    expect(isValidQuantity(-1)).toBe(false)
    expect(isValidQuantity(1.5)).toBe(false)
    expect(isValidQuantity('3')).toBe(false)
  })
})
