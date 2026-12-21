/* eslint-disable @typescript-eslint/no-explicit-any -- reads the old system's untyped export */
// Builds migration/mapping.xlsx from migration/old.json: one row per old location and per distinct
// old item name, with the proposed Inventra mapping. Edit the spreadsheet, then run import.ts.
// Refuses to overwrite an edited mapping unless given --force.
import { existsSync, readFileSync } from 'node:fs'
import ExcelJS from 'exceljs'
import { itemKey, proposeItem, proposeLocations } from './rules'

const OUT = 'migration/mapping.xlsx'
if (existsSync(OUT) && !process.argv.includes('--force'))
  throw new Error(`${OUT} exists (and may have your edits). Pass --force to rebuild it.`)
const old = JSON.parse(readFileSync('migration/old.json', 'utf8'))
const items = (old.items as any[]).filter((i) => !i.deletedAt)

const wb = new ExcelJS.Workbook()
const sheet = (name: string, cols: [string, number][], note: string) => {
  const ws = wb.addWorksheet(name)
  ws.columns = cols.map(([header, width]) => ({ header, width }))
  ws.getRow(1).font = { bold: true }
  ws.views = [{ state: 'frozen', ySplit: 1 }]
  wb.getWorksheet('Read me')?.addRow([`${name}: ${note}`])
  return ws
}
wb.addWorksheet('Read me').columns = [{ width: 140 }]
wb.getWorksheet('Read me')!.addRow([
  'Edit the white columns only. Grey columns come from the old system. Then run: npx tsx scripts/migrate/import.ts',
])

const locs = sheet(
  'Locations',
  [
    ['old_id', 28],
    ['old_name', 30],
    ['items', 8],
    ['name', 30],
    ['code', 10],
    ['type', 12],
  ],
  'name/code/type are the new location. Code: 1-10 capital letters or digits, unique. Type: branch, head_office or warehouse.',
)
const proposed = proposeLocations((old.locations as any[]).map((l) => l.name))
;(old.locations as any[]).forEach((l, i) =>
  locs.addRow([
    l.id,
    l.name,
    items.filter((x) => x.locationId === l.id).length,
    proposed[i].name,
    proposed[i].code,
    /head office/i.test(l.name) ? 'head_office' : 'branch',
  ]),
)

const rows = sheet(
  'Items',
  [
    ['old_category', 20],
    ['old_name', 40],
    ['records', 8],
    ['units', 8],
    ['mode', 11],
    ['type_name', 24],
    ['type_code', 10],
    ['category', 22],
    ['asset_name', 40],
    ['brand', 16],
  ],
  'one row per distinct old name. mode: quantity (counted, needs category) or individual (one asset per unit, needs asset_name). Same type_name = same type_code and mode. Rows sharing a type and category are added together.',
)
const groups = new Map<string, any[]>()
for (const i of items) {
  const k = itemKey(i.category, i.name)
  groups.set(k, [...(groups.get(k) ?? []), i])
}
const sorted = [...groups.values()].sort(
  (a, b) => a[0].category.localeCompare(b[0].category) || a[0].name.localeCompare(b[0].name),
)
for (const g of sorted) {
  const m = proposeItem(g[0].category, g[0].name)
  const spellings = [...new Set(g.map((i) => i.name.trim()))].join(' | ')
  const units = g.reduce((s, i) => s + (Number(i.quantity) || 1), 0)
  rows.addRow([
    g[0].category,
    spellings,
    g.length,
    units,
    m.mode,
    m.typeName,
    m.typeCode,
    m.category,
    m.assetName,
    m.brand,
  ])
}
for (const ws of [locs, rows])
  ws.eachRow((r, n) => {
    if (n > 1)
      for (const c of [1, 2, 3, ...(ws === rows ? [4] : [])])
        r.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEEEEE' } }
  })
await wb.xlsx.writeFile(OUT)
console.log(`${OUT}: ${proposed.length} locations, ${groups.size} item names`)
