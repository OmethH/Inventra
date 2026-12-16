import { describe, expect, it } from 'vitest'
import { isValidCode, locationId } from './locations'

describe('location codes', () => {
  it('normalises to an id', () => expect(locationId(' b4 ')).toBe('b4'))
  it('accepts short alphanumeric codes', () => {
    expect(isValidCode('B12')).toBe(true)
    expect(isValidCode('ho')).toBe(true)
  })
  it('rejects spaces, symbols and long codes', () => {
    expect(isValidCode('B 1')).toBe(false)
    expect(isValidCode('B-1')).toBe(false)
    expect(isValidCode('ABCDEFGHIJK')).toBe(false)
    expect(isValidCode('')).toBe(false)
  })
})
