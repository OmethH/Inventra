import { Timestamp } from 'firebase-admin/firestore'

/** JSON-safe Firestore values: timestamps become {"__ts": [seconds, nanos]}; everything else in use is plain JSON. */
export function encode(v: unknown): unknown {
  if (v instanceof Timestamp) return { __ts: [v.seconds, v.nanoseconds] }
  if (Array.isArray(v)) return v.map(encode)
  if (v && typeof v === 'object')
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)]))
  return v
}

export function decode(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(decode)
  if (v && typeof v === 'object') {
    const ts = (v as { __ts?: [number, number] }).__ts
    if (ts && Object.keys(v).length === 1) return new Timestamp(ts[0], ts[1])
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decode(x)]))
  }
  return v
}
