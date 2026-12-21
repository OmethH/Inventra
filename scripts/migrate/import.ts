/* eslint-disable @typescript-eslint/no-explicit-any -- reads the old system's untyped export */
// Imports the old inventory system (migration/old.json) into Inventra, as mapped in
// migration/mapping.xlsx. Re-runnable: every document id is derived from the old data, so a second
// run overwrites rather than duplicates. Writes migration/report.txt.
//
//   npx tsx scripts/migrate/import.ts                   dev project, must hold no other data
//   npx tsx scripts/migrate/import.ts --wipe            dev only: first delete everything but users/settings
//   npx tsx scripts/migrate/import.ts --production      required for a non-dev project
//   npx tsx scripts/migrate/import.ts --no-photos       skip photo copying (faster trial)
// Uses GOOGLE_APPLICATION_CREDENTIALS or .secrets/service-account.json for the target project.
import { readFileSync, writeFileSync } from 'node:fs'
import ExcelJS from 'exceljs'
import { cert, initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { SCRAP_ID } from '../../src/shared/types'
import { itemKey } from './rules'

const args = process.argv.slice(2)
const key = JSON.parse(
  readFileSync(
    process.env.GOOGLE_APPLICATION_CREDENTIALS ?? '.secrets/service-account.json',
    'utf8',
  ),
)
const project: string = key.project_id
const isDev = project.includes('dev')
if (!isDev && !args.includes('--production'))
  throw new Error(`${project} is not a dev project; pass --production to import into it.`)
if (args.includes('--wipe') && !isDev) throw new Error('--wipe is for dev projects only.')
initializeApp({ credential: cert(key) })
const db = getFirestore()

const BY = { id: 'migration', name: 'Data migration', role: 'super_admin' }
const now = Timestamp.now()
const audit = (at: Timestamp = now) => ({
  createdBy: BY,
  createdAt: at,
  updatedBy: BY,
  updatedAt: now,
})
const ts = (v: any): Timestamp | null => {
  const s = typeof v === 'string' ? v : v?.$ts
  const d = s ? new Date(s) : null
  return d && !isNaN(+d) ? Timestamp.fromDate(d) : null
}
const isoDate = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, '-')
    .replace(/^-|-$/g, '')

// ---- read and check the mapping
const wb = new ExcelJS.Workbook()
await wb.xlsx.readFile('migration/mapping.xlsx')
const sheetRows = (name: string) => {
  const out: string[][] = []
  wb.getWorksheet(name)!.eachRow((r, n) => {
    if (n > 1)
      out.push((r.values as unknown[]).slice(1).map((v) => (v == null ? '' : String(v).trim())))
  })
  return out
}
const errors: string[] = []
const locMap = new Map<string, { id: string; name: string; code: string; type: string }>()
for (const [oldId, , , name, code, type] of sheetRows('Locations')) {
  const c = code.toUpperCase()
  if (!/^[A-Z0-9]{1,10}$/.test(c) || c === 'SCRAP')
    errors.push(`Location ${oldId}: bad code "${code}"`)
  if (!['branch', 'head_office', 'warehouse'].includes(type))
    errors.push(`Location ${oldId}: bad type "${type}"`)
  if ([...locMap.values()].some((l) => l.code === c)) errors.push(`Location code ${c} used twice`)
  locMap.set(oldId, { id: c.toLowerCase(), name, code: c, type })
}
type Row = {
  mode: string
  typeName: string
  typeCode: string
  category: string
  assetName: string
  brand: string
}
const itemMap = new Map<string, Row>()
const types = new Map<string, { name: string; code: string; mode: string }>()
for (const [cat, spellings, , , mode, typeName, typeCode, category, assetName, brand] of sheetRows(
  'Items',
)) {
  const code = typeCode.toUpperCase()
  const row = { mode, typeName, typeCode: code, category, assetName, brand }
  const where = `Items "${spellings}"`
  if (!['quantity', 'individual'].includes(mode))
    errors.push(`${where}: mode must be quantity or individual`)
  if (!typeName || !/^[A-Z0-9]{1,10}$/.test(code))
    errors.push(`${where}: needs type_name and a valid type_code`)
  if (mode === 'quantity' && !category) errors.push(`${where}: quantity needs a category`)
  if (mode === 'individual' && !assetName) errors.push(`${where}: individual needs an asset_name`)
  const t = types.get(code)
  if (t && (t.name !== typeName || t.mode !== mode))
    errors.push(`${where}: type ${code} is "${t.name}" (${t.mode}) elsewhere`)
  types.set(code, { name: typeName, code, mode })
  for (const s of spellings.split(' | ')) itemMap.set(itemKey(cat, s), row)
}
if (errors.length) {
  console.error('Fix migration/mapping.xlsx first:\n  ' + errors.join('\n  '))
  process.exit(1)
}

// ---- target must be empty of other data
if (args.includes('--wipe')) {
  for (const c of await db.listCollections())
    if (!['users', 'settings', 'locations'].includes(c.id)) await db.recursiveDelete(c)
  for (const d of (await db.collection('locations').get()).docs)
    if (d.id !== SCRAP_ID) await db.recursiveDelete(d.ref)
  for (const u of (await db.collection('users').get()).docs) await u.ref.update({ locationIds: [] })
  console.log('Wiped business data (kept users, settings and Scrap).')
}
const foreign = [
  ...(await db.collection('locations').get()).docs.filter((d) => d.id !== SCRAP_ID),
  ...(await db.collection('itemTypes').get()).docs,
].filter((d) => d.data().createdBy?.id !== BY.id)
if (foreign.length)
  throw new Error(
    `${project} already has data not made by this migration (${foreign
      .map((d) => d.ref.path)
      .slice(0, 5)
      .join(', ')}…). Use an empty project, or --wipe on dev.`,
  )

const old = JSON.parse(readFileSync('migration/old.json', 'utf8'))
const items = (old.items as any[]).filter((i) => !i.deletedAt)
const transfers = (old.transfers as any[])
  .filter((t) => !t.deletedAt)
  .sort((a, b) => String(a.transferDate).localeCompare(String(b.transferDate)))
const report: string[] = []
const skip = (why: string) => report.push('SKIPPED ' + why)
const w = db.bulkWriter()

// ---- Scrap, locations, item types, categories
if (!(await db.doc(`locations/${SCRAP_ID}`).get()).exists)
  w.set(db.doc(`locations/${SCRAP_ID}`), {
    name: 'Scrap',
    code: 'SCRAP',
    type: 'scrap',
    address: '',
    managerIds: [],
    active: true,
    system: true,
    ...audit(),
  })
for (const l of locMap.values())
  w.set(db.doc(`locations/${l.id}`), {
    name: l.name,
    code: l.code,
    type: l.type,
    address: '',
    managerIds: [],
    active: true,
    ...audit(),
  })
for (const t of types.values())
  w.set(db.doc(`itemTypes/${t.code.toLowerCase()}`), {
    name: t.name,
    code: t.code,
    trackingMode: t.mode,
    description: 'Imported from the old inventory system.',
    active: true,
    inUse: true,
    ...audit(),
  })
const catId = (r: Row) => `${r.typeCode.toLowerCase()}-${slug(r.category)}`
const cats = new Map<string, Row>()
for (const r of itemMap.values()) if (r.mode === 'quantity') cats.set(catId(r), r)
const num = (s: string) => parseFloat(s) || 0
;[...cats.entries()]
  .sort(
    ([, a], [, b]) =>
      a.typeCode.localeCompare(b.typeCode) ||
      num(a.category) - num(b.category) ||
      a.category.localeCompare(b.category),
  )
  .forEach(([id, r], i) =>
    w.set(db.doc(`categories/${id}`), {
      itemTypeId: r.typeCode.toLowerCase(),
      name: r.category,
      sortOrder: i,
      active: true,
      ...audit(),
    }),
  )

// ---- items: assets (one per unit) or stock (summed per location and category)
const assetsOf = new Map<string, string[]>() // old item id -> asset ids
const tagNo = new Map<string, number>()
const stock = new Map<string, { loc: string; cat: string; qty: number }>()
const photoJobs: { assetId: string; url: string }[] = []
const firstTransfer = new Map<string, any>()
for (const t of transfers) if (!firstTransfer.has(t.itemId)) firstTransfer.set(t.itemId, t)
const sortedItems = [...items].sort((a, b) => String(a.itemCode).localeCompare(String(b.itemCode)))
for (const i of sortedItems) {
  const r = itemMap.get(itemKey(i.category, i.name))
  const loc = locMap.get(i.locationId)
  if (!r) {
    skip(`${i.itemCode} "${i.name}": not in the mapping`)
    continue
  }
  if (!loc) {
    skip(`${i.itemCode} "${i.name}": unknown location ${i.locationId}`)
    continue
  }
  const qty = Math.round(Number(i.quantity))
  if (!(qty > 0)) {
    skip(`${i.itemCode} "${i.name}": quantity "${i.quantity}"`)
    continue
  }
  if (r.mode === 'quantity') {
    const k = `${loc.id}_${catId(r)}`
    stock.set(k, { loc: loc.id, cat: catId(r), qty: (stock.get(k)?.qty ?? 0) + qty })
    continue
  }
  const created = ts(i.createdAt) ?? now
  const ft = firstTransfer.get(i.id)
  const ftAt = ft && ts(`${ft.transferDate}T12:00:00+05:30`)
  const addedAt = ftAt && ftAt.toMillis() < created.toMillis() ? ftAt : created
  const origin = ft ? (locMap.get(ft.fromLocationId) ?? loc) : loc
  const oldRef = [i.itemCode, i.barcode && `barcode ${i.barcode}`].filter(Boolean).join(', ')
  const notes = [
    `Old system: ${oldRef}.`,
    i.status === 'Transfer' && 'Marked "in transfer" in the old system.',
    i.notes,
  ]
    .filter(Boolean)
    .join(' ')
  const ids: string[] = []
  for (let n = 1; n <= qty; n++) {
    const id = qty === 1 ? `old-${i.id}` : `old-${i.id}-${n}`
    const no = (tagNo.get(r.typeCode) ?? 0) + 1
    tagNo.set(r.typeCode, no)
    ids.push(id)
    w.set(db.doc(`assets/${id}`), {
      assetTag: `PW-${r.typeCode}-${String(no).padStart(4, '0')}`,
      itemTypeId: r.typeCode.toLowerCase(),
      itemTypeName: r.typeName,
      name: r.assetName,
      brand: r.brand,
      model: '',
      serialNo: i.serialNumber ?? '',
      locationId: loc.id,
      locationName: loc.name,
      status: 'in_use',
      condition: '',
      purchaseDate: isoDate(i.purchaseDate),
      purchaseCost: Number(i.price) > 0 ? Number(i.price) : null,
      warrantyEndDate: isoDate(i.warrantyExpiry),
      supplierId: null,
      supplierName: i.supplier || null,
      photos: [],
      notes,
      ...audit(created),
    })
    w.set(db.doc(`assets/${id}/history/migration-added`), {
      type: 'added',
      locationName: origin.name,
      at: addedAt,
      by: BY,
      note: `Imported from the old inventory system (${oldRef}).`,
    })
    if (i.image) photoJobs.push({ assetId: id, url: i.image })
  }
  assetsOf.set(i.id, ids)
}
for (const [code, n] of tagNo) w.set(db.doc(`counters/assetTag-${code}`), { value: n })
for (const [k, s] of stock) {
  const r = cats.get(s.cat)!
  const loc = [...locMap.values()].find((l) => l.id === s.loc)!
  w.set(db.doc(`stock/${k}`), {
    locationId: s.loc,
    locationName: loc.name,
    itemTypeId: r.typeCode.toLowerCase(),
    itemTypeName: r.typeName,
    categoryId: s.cat,
    categoryName: r.category,
    quantity: s.qty,
    updatedBy: BY,
    updatedAt: now,
  })
  w.set(db.doc(`categories/${s.cat}/history/migration-${s.loc}`), {
    type: 'added',
    locationName: loc.name,
    quantity: s.qty,
    locationIds: [s.loc],
    at: now,
    by: BY,
    note: 'Opening stock imported from the old inventory system.',
  })
}

// ---- old transfers -> history entries (not new Inventra transfers)
let movedAssets = 0
let movedStock = 0
for (const t of transfers) {
  const item = (old.items as any[]).find((i) => i.id === t.itemId)
  const from = locMap.get(t.fromLocationId)
  const to = locMap.get(t.toLocationId)
  if (!item || item.deletedAt) {
    skip(`transfer ${t.transferRef}: its item was deleted in the old system`)
    continue
  }
  if (!from || !to) {
    skip(`transfer ${t.transferRef}: unknown location`)
    continue
  }
  const r = itemMap.get(itemKey(item.category, item.name))
  if (!r) {
    skip(`transfer ${t.transferRef}: item "${item.name}" not in the mapping`)
    continue
  }
  const at = ts(`${t.transferDate}T12:00:00+05:30`) ?? ts(t.createdAt) ?? now
  const entry = {
    type: 'transfer',
    transferId: '',
    transferNo: `${t.transferRef} (old system)`,
    fromLocationName: from.name,
    toLocationName: to.name,
    at,
    by: { ...BY, name: t.approvedBy || t.matterHandledBy || 'Old system' },
  }
  if (r.mode === 'quantity') {
    w.set(db.doc(`categories/${catId(r)}/history/${t.id}`), {
      ...entry,
      quantity: Math.round(Number(t.transferQuantity)) || 1,
      categoryLabel: `${r.typeName} ${r.category}`,
      locationIds: [from.id, to.id],
    })
    movedStock++
  } else
    for (const id of assetsOf.get(item.id) ?? []) {
      w.set(db.doc(`assets/${id}/history/${t.id}`), entry)
      movedAssets++
    }
}
await w.close()
const assetCount = [...assetsOf.values()].flat().length
console.log(
  `Wrote ${locMap.size} locations, ${types.size} item types, ${cats.size} categories, ${assetCount} assets, ${stock.size} stock rows, ${movedAssets + movedStock} transfer history entries.`,
)

// ---- photos: Cloudinary resizes on request; each distinct image is fetched once
let photos = 0
if (!args.includes('--no-photos')) {
  const cache = new Map<string, Promise<{ data: string; width: number; height: number } | null>>()
  const steps = [
    'w_1280,h_1280,c_limit,q_70',
    'w_1000,h_1000,c_limit,q_60',
    'w_800,h_800,c_limit,q_50',
  ]
  const fetchPhoto = async (url: string) => {
    for (const s of steps) {
      const res = await fetch(url.replace('/upload/', `/upload/${s},f_jpg/`))
      if (!res.ok) return null
      const buf = Buffer.from(await res.arrayBuffer())
      if (buf.length <= 150_000)
        return { data: 'data:image/jpeg;base64,' + buf.toString('base64'), ...jpegSize(buf) }
    }
    return null
  }
  const pw = db.bulkWriter()
  for (let k = 0; k < photoJobs.length; k += 8)
    await Promise.all(
      photoJobs.slice(k, k + 8).map(async ({ assetId, url }) => {
        if (!cache.has(url))
          cache.set(
            url,
            fetchPhoto(url).catch(() => null),
          )
        const p = await cache.get(url)!
        if (!p) return skip(`photo for ${assetId}: could not fetch ${url}`)
        pw.set(db.doc(`assets/${assetId}/photos/migration`), { ...p, by: BY, at: now })
        photos++
      }),
    )
  await pw.close()
  console.log(`Copied ${photos} photos (${cache.size} distinct images).`)
}

/** Width and height from a JPEG's start-of-frame marker. */
function jpegSize(b: Buffer) {
  let i = 2
  while (i < b.length) {
    const m = b[i + 1]
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m))
      return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) }
    i += 2 + b.readUInt16BE(i + 2)
  }
  return { width: 0, height: 0 }
}

// ---- report: units per location, old vs new
const lines = ['Location | old units | new machines | new counted units']
for (const [oldId, l] of locMap) {
  const oldUnits = items
    .filter((i) => i.locationId === oldId)
    .reduce((s, i) => s + (Math.round(Number(i.quantity)) || 0), 0)
  const a = (await db.collection('assets').where('locationId', '==', l.id).count().get()).data()
    .count
  const q = [...stock.values()].filter((s) => s.loc === l.id).reduce((s, x) => s + x.qty, 0)
  lines.push(`${l.name} | ${oldUnits} | ${a} | ${q}${oldUnits === a + q ? '' : '  <-- differs'}`)
}
writeFileSync(
  'migration/report.txt',
  [
    `Import into ${project}, ${new Date().toISOString()}`,
    ...lines,
    '',
    `${photos} photos copied`,
    ...report,
  ].join('\n'),
)
console.log(lines.join('\n'))
console.log(`${report.length} skipped (see migration/report.txt)`)
