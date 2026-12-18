// Writes a backup made by scripts/backup.ts back into a project (documents are overwritten, none deleted):
//   npx tsx scripts/restore.ts backup.json <project-id>
// The project id must match the service account in use: a guard against restoring into the wrong project.
import { readFileSync } from 'node:fs'
import { cert, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { decode } from './backup-codec'

const [file, target] = process.argv.slice(2)
if (!file || !target) throw new Error('Usage: tsx scripts/restore.ts <backup.json> <project-id>')
const key = JSON.parse(
  readFileSync(
    process.env.GOOGLE_APPLICATION_CREDENTIALS ?? '.secrets/service-account.json',
    'utf8',
  ),
)
if (key.project_id !== target)
  throw new Error(`The service account is for "${key.project_id}", not "${target}".`)
initializeApp({ credential: cert(key) })
const db = getFirestore()

const { docs, projectId, at } = JSON.parse(readFileSync(file, 'utf8')) as {
  docs: Record<string, unknown>
  projectId: string
  at: string
}
const paths = Object.keys(docs)
for (let i = 0; i < paths.length; i += 400) {
  const batch = db.batch()
  for (const p of paths.slice(i, i + 400)) batch.set(db.doc(p), decode(docs[p]) as object)
  await batch.commit()
}
console.log(`Restored ${paths.length} documents (backup of ${projectId} from ${at}) into ${target}`)
process.exit(0)
