import { describe, expect, it } from 'vitest'
import { dataUrlBytes, fitWithin } from './image'

describe('fitWithin', () => {
  it('scales the longer side down to max, keeping aspect ratio', () => {
    expect(fitWithin(4000, 3000, 1280)).toEqual({ width: 1280, height: 960 })
    expect(fitWithin(3000, 4000, 1280)).toEqual({ width: 960, height: 1280 })
  })
  it('never scales small images up', () =>
    expect(fitWithin(600, 400, 1280)).toEqual({ width: 600, height: 400 }))
})

describe('dataUrlBytes', () => {
  it('decodes base64 length including padding', () => {
    expect(dataUrlBytes('data:image/jpeg;base64,' + btoa('abc'))).toBe(3)
    expect(dataUrlBytes('data:image/jpeg;base64,' + btoa('abcd'))).toBe(4)
    expect(dataUrlBytes('data:image/jpeg;base64,' + btoa('abcde'))).toBe(5)
  })
})
