import { describe, expect, it } from 'vitest'
import { normaliseDate, validateEquipment, validateWorkbook, type ImportContext } from './importer'

const ctx: ImportContext = {
  types: [
    { id: 'tm', code: 'TM', name: 'Treadmill', trackingMode: 'individual', active: true },
    { id: 'db', code: 'DB', name: 'Dumbbell', trackingMode: 'quantity', active: true },
    { id: 'kb', code: 'KB', name: 'Kettlebell', trackingMode: 'quantity', active: true },
  ],
  locations: [
    { id: 'b1', code: 'B1', name: 'Branch 1', type: 'branch', active: true },
    { id: 'old', code: 'OLD', name: 'Old', type: 'branch', active: false },
    { id: 'scrap', code: 'SCRAP', name: 'Scrap', type: 'scrap', active: true },
  ],
  categories: [
    { id: 'db10', itemTypeId: 'db', name: '10 kg', active: true },
    { id: 'kb8', itemTypeId: 'kb', name: '8 kg', active: true },
  ],
}
const equipment = (rows: (string | number | Date | null)[][]) => ({
  name: 'Equipment',
  rows: [
    [
      'Type code*',
      'Location code*',
      'Name',
      'Serial no',
      'Status',
      'Purchase date',
      'Purchase cost',
    ],
    ...rows,
  ],
})
const stock = (rows: (string | number | null)[][]) => ({
  name: 'Stock',
  rows: [['Location code*', 'Type code*', 'Category*', 'Quantity*', 'Total cost'], ...rows],
})

describe('import validation', () => {
  it('accepts good equipment rows and fills defaults', () => {
    const [r] = validateWorkbook(
      [equipment([['tm', 'b1', '', 'SN1', '', new Date('2025-01-15T00:00:00Z'), '850,000']])],
      ctx,
    )
    expect(r.errors).toEqual([])
    expect(r).toMatchObject({
      kind: 'equipment',
      rowNo: 2,
      itemTypeId: 'tm',
      location: { id: 'b1', name: 'Branch 1' },
    })
    if (r.kind !== 'equipment') throw new Error()
    expect(r.form).toMatchObject({
      name: 'Treadmill',
      status: 'in_use',
      purchaseDate: '2025-01-15',
      purchaseCost: 850000,
    })
  })

  it('reports every problem on a bad equipment row', () => {
    const [r] = validateWorkbook(
      [equipment([['DB', 'SCRAP', 'x', '', 'broken', '31/02/2025', -5]])],
      ctx,
    )
    expect(r.errors).toEqual([
      'Dumbbell is tracked by quantity (use the Stock sheet)',
      'Cannot import into Scrap',
      'Status must be "in use" or "in storage"',
      'Purchase date: "31/02/2025" is not a real date',
      'Purchase cost must be a number of 0 or more',
    ])
  })

  it('validates stock rows, including a brand-new type (kettlebells) with no code change', () => {
    const rows = validateWorkbook(
      [
        stock([
          ['B1', 'KB', ' 8  KG ', 3, ''],
          ['B1', 'DB', '12 kg', 2, ''],
          ['OLD', 'DB', '10 kg', 0, ''],
        ]),
      ],
      ctx,
    )
    expect(rows[0]).toMatchObject({
      errors: [],
      categoryId: 'kb8',
      quantity: 3,
      label: 'Kettlebell 8 kg',
    })
    expect(rows[1].errors).toEqual(['Dumbbell has no category "12 kg"'])
    expect(rows[2].errors).toEqual([
      'Location Old is inactive',
      'Quantity must be a whole number of at least 1',
    ])
  })

  it('recognises a CSV by its headers', () => {
    const csv = { name: 'CSV', rows: stock([['B1', 'DB', '10 kg', 4, '']]).rows }
    expect(validateWorkbook([csv], ctx)[0]).toMatchObject({ kind: 'stock', errors: [] })
  })
})

describe('normaliseDate', () => {
  it('accepts ISO and day/month/year', () => {
    expect(normaliseDate('2026-1-5').value).toBe('2026-01-05')
    expect(normaliseDate('18/12/2026').value).toBe('2026-12-18')
    expect(normaliseDate('').value).toBeNull()
  })
  it('rejects nonsense', () => expect(normaliseDate('next week').error).toMatch(/not a date/))
})

describe('supplier column', () => {
  const ctx2 = {
    types: [{ id: 'tm', code: 'TM', name: 'Treadmill', trackingMode: 'individual', active: true }],
    locations: [{ id: 'b1', code: 'B1', name: 'Branch 1', type: 'branch', active: true }],
    categories: [],
    suppliers: [{ id: 's1', name: 'ABC Fitness', active: true }],
  }
  const sheet = (sup: string) => ({
    name: 'Equipment',
    rows: [
      ['Type code*', 'Location code*', 'Serial no', 'Supplier'],
      ['TM', 'B1', 'X', sup],
    ],
  })
  it('matches the directory case-insensitively', () => {
    const [r] = validateEquipment(sheet(' abc  fitness '), ctx2)
    expect(r.errors).toEqual([])
    expect(r.kind === 'equipment' && [r.form.supplierId, r.form.supplierName]).toEqual([
      's1',
      'ABC Fitness',
    ])
  })
  it('rejects an unknown supplier and allows blank', () => {
    expect(validateEquipment(sheet('Nobody Ltd'), ctx2)[0].errors[0]).toMatch(/Unknown supplier/)
    expect(validateEquipment(sheet(''), ctx2)[0].errors).toEqual([])
  })
})
