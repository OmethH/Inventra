import { describe, expect, it } from 'vitest'
import { assetTag, codeToId, isValidCode } from './codes'

describe('codes', () => {
  it('normalises to an id', () => expect(codeToId(' b4 ')).toBe('b4'))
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

describe('assetTag', () => {
  it('pads to 4 digits', () => expect(assetTag('TM', 14)).toBe('PW-TM-0014'))
  it('grows past 9999', () => expect(assetTag('TM', 12345)).toBe('PW-TM-12345'))
})
