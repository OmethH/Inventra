import { describe, expect, it } from 'vitest'
import {
  arrivalStatus,
  colomboYear,
  transferNumber,
  validateTransferInput,
  type TransferInput,
} from './transfers'

const base: TransferInput = {
  from: { id: 'b1', name: 'Branch 1' },
  to: { id: 'b3', name: 'Branch 3' },
  assetIds: ['a1'],
  stock: [],
  reason: '',
}

describe('validateTransferInput', () => {
  it('accepts a simple transfer', () => expect(validateTransferInput(base)).toBeNull())
  it('rejects same from and to', () =>
    expect(validateTransferInput({ ...base, to: base.from })).toMatch(/different/))
  it('rejects an empty transfer', () =>
    expect(validateTransferInput({ ...base, assetIds: [] })).toMatch(/at least one/))
  it('rejects duplicates and bad quantities', () => {
    expect(validateTransferInput({ ...base, assetIds: ['a1', 'a1'] })).toMatch(/twice/)
    expect(
      validateTransferInput({
        ...base,
        stock: [
          { categoryId: 'c', quantity: 1 },
          { categoryId: 'c', quantity: 2 },
        ],
      }),
    ).toMatch(/twice/)
    expect(validateTransferInput({ ...base, stock: [{ categoryId: 'c', quantity: 0 }] })).toMatch(
      /whole/,
    )
    expect(validateTransferInput({ ...base, stock: [{ categoryId: 'c', quantity: 1.5 }] })).toMatch(
      /whole/,
    )
  })
  it('requires an approved disposal, an outcome, and buyer + amount when sold, for Scrap', () => {
    expect(validateTransferInput({ ...base, to: { id: 'scrap', name: 'Scrap' } })).toMatch(
      /approval/,
    )
    const toScrap = { ...base, to: { id: 'scrap', name: 'Scrap' }, disposalId: 'd1' }
    expect(validateTransferInput(toScrap)).toMatch(/outcome/)
    expect(validateTransferInput({ ...toScrap, disposal: { outcome: 'scrapped' } })).toBeNull()
    expect(
      validateTransferInput({ ...toScrap, disposal: { outcome: 'sold', amount: 5000 } }),
    ).toMatch(/buyer/)
    expect(
      validateTransferInput({ ...toScrap, disposal: { outcome: 'sold', buyer: 'X' } }),
    ).toMatch(/amount/)
    expect(
      validateTransferInput({ ...toScrap, disposal: { outcome: 'sold', buyer: 'X', amount: 0 } }),
    ).toBeNull()
  })
  it('only lets items leave Scrap by reversal', () => {
    const fromScrap = { ...base, from: { id: 'scrap', name: 'Scrap' } }
    expect(validateTransferInput(fromScrap)).toMatch(/reversing/)
    expect(
      validateTransferInput({ ...fromScrap, reversalOf: { id: 't', transferNo: 'TRF-2026-0001' } }),
    ).toBeNull()
  })
})

describe('transfer helpers', () => {
  it('numbers transfers per year', () => expect(transferNumber(2026, 7)).toBe('TRF-2026-0007'))
  it('uses the Colombo calendar year', () => {
    expect(colomboYear(new Date('2026-12-31T18:29:00Z'))).toBe(2026) // 23:59 in Colombo
    expect(colomboYear(new Date('2026-12-31T18:31:00Z'))).toBe(2027) // 00:01 on 1 Jan in Colombo
  })
  it('sets status on arrival', () => {
    expect(arrivalStatus({ status: 'in_storage' }, 'b3')).toBe('in_storage')
    expect(
      arrivalStatus({ status: 'in_use' }, 'scrap', { outcome: 'sold', buyer: 'X', amount: 1 }),
    ).toBe('sold')
    expect(arrivalStatus({ status: 'scrapped' }, 'b1')).toBe('in_use')
  })
})
