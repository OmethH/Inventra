import { describe, expect, it } from 'vitest'
import { cleanAssetForm, type AssetForm } from './assets'

const base: AssetForm = {
  name: ' Treadmill ',
  brand: 'Life Fitness ',
  model: '',
  serialNo: ' SN1 ',
  status: 'in_use',
  condition: 'Good',
  purchaseDate: '',
  purchaseCost: null,
  warrantyEndDate: ' ',
  supplierId: '  ',
  supplierName: 'Stale',
  notes: '',
}

describe('cleanAssetForm', () => {
  it('trims text and nulls empty optional fields', () => {
    const c = cleanAssetForm(base)
    expect(c.name).toBe('Treadmill')
    expect(c.serialNo).toBe('SN1')
    expect(c.purchaseDate).toBeNull()
    expect(c.warrantyEndDate).toBeNull()
    expect(c.supplierId).toBeNull()
    expect(c.supplierName).toBeNull()
  })
  it('turns a typed cost into a number and blank cost into null', () => {
    expect(
      cleanAssetForm({ ...base, purchaseCost: '850000' as unknown as number }).purchaseCost,
    ).toBe(850000)
    expect(
      cleanAssetForm({ ...base, purchaseCost: '' as unknown as number }).purchaseCost,
    ).toBeNull()
  })
})
