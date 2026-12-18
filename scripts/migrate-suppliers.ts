// Phase 3 migration: Phase 1 stored the supplier on equipment as free text in `supplierId`.
// This turns each distinct text into a supplier record and points the equipment at it.
// Purchase notes in stock history are append-only and keep their text (CLAUDE.md rule 5).
//   npx tsx scripts/migrate-suppliers.ts           (dry run: prints what would change)
//   npx tsx scripts/migrate-suppliers.ts --apply   (writes)
// Uses GOOGLE_APPLICATION_CREDENTIALS or .secrets/service-account.json, so it works on production too.
import { readFileSync } from 'node:fs'
import { cert, initializeApp } from 'firebase-admin/app'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import type { Actor } from '../src/shared/types'

const key = JSON.parse(
  readFileSync(
    process.env.GOOGLE_APPLICATION_CREDENTIALS ?? '.secrets/service-account.json',
    'utf8',
  ),
)
initializeApp({ credential: cert(key) })
const db = getFirestore()
const apply = process.argv.includes('--apply')
const by: Actor = { id: 'migration', name: 'System migration', role: 'super_admin' }
const now = FieldValue.serverTimestamp()
const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()

const suppliers = await db.collection('suppliers').get()
const ids = new Set(suppliers.docs.map((d) => d.id))
const byName = new Map(suppliers.docs.map((d) => [norm(d.data().name), d.id]))
const assets = await db.collection('assets').get()
let moved = 0
let created = 0
for (const a of assets.docs) {
  const text = a.data().supplierId as string | null
  if (!text || ids.has(text)) continue
  let id = byName.get(norm(text))
  if (!id) {
    const ref = db.collection('suppliers').doc()
    id = ref.id
    byName.set(norm(text), id)
    created++
    console.log(`new supplier "${text.trim()}"`)
    if (apply)
      await ref.set({
        name: text.trim(),
        contactPerson: '',
        phone: '',
        email: '',
        address: '',
        notes: 'Created by migration',
        supplies: ['equipment'],
        active: true,
        createdBy: by,
        createdAt: now,
        updatedBy: by,
        updatedAt: now,
      })
  }
  moved++
  console.log(`${a.data().assetTag}: "${text}" -> ${id}`)
  if (apply)
    await a.ref.update({ supplierId: id, supplierName: text.trim(), updatedBy: by, updatedAt: now })
}
console.log(`${apply ? 'Done' : 'Dry run'}: ${created} suppliers, ${moved} equipment records.`)
process.exit(0)
