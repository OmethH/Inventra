import { describe, expect, it } from 'vitest'
import { parseCsv, toCsv } from './sheets'

describe('parseCsv', () => {
  it('handles quotes, embedded commas, quotes and newlines, CRLF and BOM', () => {
    const text = '\uFEFFa,b,c\r\n"x, y","he said ""hi""","multi\nline"\r\n\r\n1,,3\n'
    expect(parseCsv(text)).toEqual([
      ['a', 'b', 'c'],
      ['x, y', 'he said "hi"', 'multi\nline'],
      ['1', '', '3'],
    ])
  })
  it('keeps a last line without a trailing newline', () =>
    expect(parseCsv('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]))
})

describe('toCsv', () => {
  it('round-trips through parseCsv', () => {
    const rows = [
      ['Name', 'Note'],
      ['Bench, flat', 'say "hello"'],
      ['x', null],
    ]
    expect(parseCsv(toCsv(rows))).toEqual([
      ['Name', 'Note'],
      ['Bench, flat', 'say "hello"'],
      ['x', ''],
    ])
  })
  it('writes dates as YYYY-MM-DD', () =>
    expect(toCsv([[new Date('2026-12-18T00:00:00Z')]])).toBe('\uFEFF2026-12-18'))
})
