import { describe, expect, it } from 'vitest'
import { isDuplicateCategory, nextSortOrder } from './itemTypes'

const cats = [
  { id: 'a', name: '10 kg', sortOrder: 0 },
  { id: 'b', name: '1.2 m x 2 m', sortOrder: 4 },
]

describe('categories', () => {
  it('detects duplicates ignoring case and extra spaces', () => {
    expect(isDuplicateCategory(cats, ' 10  KG ')).toBe(true)
    expect(isDuplicateCategory(cats, '12 kg')).toBe(false)
  })
  it('allows a category to keep its own name when renaming', () => {
    expect(isDuplicateCategory(cats, '10 kg', 'a')).toBe(false)
  })
  it('appends after the highest sort order', () => {
    expect(nextSortOrder(cats)).toBe(5)
    expect(nextSortOrder([])).toBe(0)
  })
})
