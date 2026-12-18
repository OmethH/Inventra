// Exports every Firestore document (subcollections included) to one JSON file:
//   npx tsx scripts/backup.ts backup.json
// Uses the service account in GOOGLE_APPLICATION_CREDENTIALS (or .secrets/service-account.json).
// ponytail: one read per document plus one per document for its subcollection list; fine to tens of
// thousands of documents on the free plan (50k reads/day). Past that, use managed exports (Blaze).
import { readFileSync, writeFileSync } from 'node:fs'
import { cert, initializeApp } from 'firebase-admin/app'
import { getFirestore, type CollectionReference } from 'firebase-admin/firestore'
import { encode } from './backup-codec'

const out = process.argv[2]
if (!out) throw new Error('Usage: tsx scripts/backup.ts <out.json>')
const key = JSON.parse(
  readFileSync(
    process.env.GOOGLE_APPLICATION_CREDENTIALS ?? '.secrets/service-account.json',
    'utf8',
  ),
)
initializeApp({ credential: cert(key) })
const db = getFirestore()

const docs: Record<string, unknown> = {}
async function walk(cols: CollectionReference[]) {
  for (const col of cols)
    for (const d of (await col.get()).docs) {
      docs[d.ref.path] = encode(d.data())
      await walk(await d.ref.listCollections())
    }
}
await walk(await db.listCollections())
writeFileSync(
  out,
  JSON.stringify({ projectId: key.project_id, at: new Date().toISOString(), docs }),
)
console.log(`Backed up ${Object.keys(docs).length} documents from ${key.project_id} to ${out}`)
process.exit(0)
