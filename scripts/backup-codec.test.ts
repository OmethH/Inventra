import { describe, expect, it } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'
import { decode, encode } from './backup-codec'

describe('backup codec', () => {
  it('round-trips nested timestamps through JSON', () => {
    const doc = {
      at: new Timestamp(1797605007, 925000000),
      by: { name: 'K' },
      list: [{ t: new Timestamp(1, 2) }, 3],
      n: null,
    }
    const back = decode(JSON.parse(JSON.stringify(encode(doc)))) as typeof doc
    expect(back.at.isEqual(doc.at)).toBe(true)
    expect((back.list[0] as { t: Timestamp }).t.isEqual(new Timestamp(1, 2))).toBe(true)
    expect(back.by).toEqual({ name: 'K' })
    expect(back.n).toBeNull()
  })
})
