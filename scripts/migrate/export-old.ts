/* eslint-disable @typescript-eslint/no-explicit-any -- reads the old system's untyped export */
// Read-only export of the old inventory system's Firestore into migration/old.json (gitignored).
// Uses the Firebase CLI's login, which needs read access to the old project. Usage:
//   npx tsx scripts/migrate/export-old.ts <old-project-id>
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const project = process.argv[2]
if (!project) throw new Error('Usage: tsx scripts/migrate/export-old.ts <old-project-id>')
const auth = createRequire(import.meta.url)('firebase-tools/lib/auth.js')
const { access_token } = await auth.getAccessToken(
  auth.getGlobalDefaultAccount().tokens.refresh_token,
  [],
)
const base = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`
const headers = { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' }

type V = Record<string, unknown>
const val = (v: V): unknown => {
  const [k, x] = Object.entries(v)[0] as [string, any]
  if (k === 'mapValue')
    return Object.fromEntries(Object.entries(x.fields ?? {}).map(([a, b]) => [a, val(b as V)]))
  if (k === 'arrayValue') return (x.values ?? []).map(val)
  if (k === 'integerValue') return Number(x)
  if (k === 'nullValue') return null
  if (k === 'timestampValue') return { $ts: x }
  return x
}

const { collectionIds } = await (
  await fetch(`${base}:listCollectionIds`, { method: 'POST', headers, body: '{}' })
).json()
const out: Record<string, V[]> = {}
for (const c of collectionIds as string[]) {
  out[c] = []
  let page = ''
  do {
    const j = await (await fetch(`${base}/${c}?pageSize=300&pageToken=${page}`, { headers })).json()
    if (j.error) throw new Error(JSON.stringify(j.error))
    for (const d of j.documents ?? [])
      out[c].push({
        id: d.name.split('/').pop(),
        ...Object.fromEntries(Object.entries(d.fields ?? {}).map(([a, b]) => [a, val(b as V)])),
      })
    page = j.nextPageToken ?? ''
  } while (page)
}
mkdirSync('migration', { recursive: true })
writeFileSync('migration/old.json', JSON.stringify(out))
console.log(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])))
