import type { Cell, Sheet } from '@/lib/sheets'
import { createAsset, type AssetForm } from '@/services/assets'
import { addStock } from '@/services/stock'
import { SCRAP_ID, type Actor, type Purchase } from '@/shared/types'

// ---- template layout (header text is matched case-insensitively; * marks required)
export const EQUIPMENT_HEADERS = [
  'Type code*',
  'Location code*',
  'Name',
  'Brand',
  'Model',
  'Serial no',
  'Status',
  'Condition',
  'Purchase date',
  'Purchase cost',
  'Warranty end',
  'Supplier',
  'Notes',
] as const
export const STOCK_HEADERS = [
  'Location code*',
  'Type code*',
  'Category*',
  'Quantity*',
  'Purchase date',
  'Total cost',
  'Supplier',
  'Note',
] as const

export interface ImportContext {
  types: { id: string; code: string; name: string; trackingMode: string; active: boolean }[]
  locations: { id: string; code: string; name: string; type: string; active: boolean }[]
  categories: { id: string; itemTypeId: string; name: string; active: boolean }[]
  /** Optional: when given, the Supplier column must name one of these (case-insensitive). */
  suppliers?: { id: string; name: string; active: boolean }[]
}

/** Matches the Supplier column to the directory. Blank = no supplier. */
function findSupplier(name: string, ctx: ImportContext, errors: string[]) {
  if (!name) return null
  if (!ctx.suppliers) return { id: null, name } // no directory given: keep the name only
  const norm = (x: string) => x.replace(/\s+/g, ' ').trim().toLowerCase()
  const s = ctx.suppliers.find((x) => norm(x.name) === norm(name))
  if (!s) errors.push(`Unknown supplier "${name}". Add it under Suppliers first, or leave it blank`)
  else if (!s.active) errors.push(`Supplier ${s.name} is inactive`)
  return s ? { id: s.id, name: s.name } : null
}
export interface EquipmentRow {
  kind: 'equipment'
  rowNo: number
  errors: string[]
  itemTypeId: string
  location: { id: string; name: string }
  form: AssetForm
}
export interface StockRow {
  kind: 'stock'
  rowNo: number
  errors: string[]
  location: { id: string; name: string }
  categoryId: string
  label: string
  quantity: number
  purchase: Purchase
  note: string
}
export type ImportRow = EquipmentRow | StockRow

const key = (s: unknown) =>
  String(s ?? '')
    .replace(/\*/g, '')
    .trim()
    .toLowerCase()
const text = (v: Cell | undefined) =>
  v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? '').trim()

/** Excel dates arrive as Date (UTC midnight); people type 2026-12-18 or 18/12/2026. */
export function normaliseDate(v: Cell | undefined): { value: string | null; error?: string } {
  if (v == null || v === '') return { value: null }
  if (v instanceof Date)
    return isNaN(v.getTime())
      ? { value: null, error: 'bad date' }
      : { value: v.toISOString().slice(0, 10) }
  const s = String(v).trim()
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  const dmy = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/)
  if (!m && dmy) m = [s, dmy[3], dmy[2], dmy[1]] as RegExpMatchArray
  if (!m) return { value: null, error: `"${s}" is not a date (use YYYY-MM-DD)` }
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const dt = new Date(Date.UTC(y, mo - 1, d))
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d)
    return { value: null, error: `"${s}" is not a real date` }
  return { value: dt.toISOString().slice(0, 10) }
}

function money(v: Cell | undefined, label: string, errors: string[]): number | null {
  if (v == null || v === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[,\s]|LKR|Rs\.?/gi, ''))
  if (!Number.isFinite(n) || n < 0) {
    errors.push(`${label} must be a number of 0 or more`)
    return null
  }
  return n
}

/** Turns a sheet into objects keyed by lower-cased header, keeping the spreadsheet row number. */
function records(sheet: Sheet) {
  const [header = [], ...body] = sheet.rows
  const keys = header.map(key)
  return body.map((r, i) => ({
    rowNo: i + 2,
    get: (h: string) => r[keys.indexOf(key(h))] as Cell | undefined,
  }))
}

function findLocation(code: string, ctx: ImportContext, errors: string[]) {
  const l = ctx.locations.find((x) => x.code.toLowerCase() === code.toLowerCase())
  if (!code) errors.push('Location code is required')
  else if (!l) errors.push(`Unknown location code "${code}"`)
  else if (l.id === SCRAP_ID) errors.push('Cannot import into Scrap')
  else if (!l.active) errors.push(`Location ${l.name} is inactive`)
  return l && l.id !== SCRAP_ID && l.active ? { id: l.id, name: l.name } : { id: '', name: '' }
}

function findType(
  code: string,
  mode: 'individual' | 'quantity',
  ctx: ImportContext,
  errors: string[],
) {
  const t = ctx.types.find((x) => x.code.toLowerCase() === code.toLowerCase())
  if (!code) errors.push('Type code is required')
  else if (!t) errors.push(`Unknown type code "${code}"`)
  else if (t.trackingMode !== mode)
    errors.push(
      `${t.name} is tracked ${t.trackingMode === 'quantity' ? 'by quantity (use the Stock sheet)' : 'individually (use the Equipment sheet)'}`,
    )
  else if (!t.active) errors.push(`Type ${t.name} is inactive`)
  return t?.trackingMode === mode && t.active ? t : undefined
}

export function validateEquipment(sheet: Sheet, ctx: ImportContext): EquipmentRow[] {
  return records(sheet).map(({ rowNo, get }) => {
    const errors: string[] = []
    const type = findType(text(get('Type code')), 'individual', ctx, errors)
    const location = findLocation(text(get('Location code')), ctx, errors)
    const status = (text(get('Status')).toLowerCase().replace(/\s+/g, '_') ||
      'in_use') as AssetForm['status']
    if (!['in_use', 'in_storage'].includes(status))
      errors.push('Status must be "in use" or "in storage"')
    const pd = normaliseDate(get('Purchase date'))
    const wd = normaliseDate(get('Warranty end'))
    if (pd.error) errors.push(`Purchase date: ${pd.error}`)
    if (wd.error) errors.push(`Warranty end: ${wd.error}`)
    const sup = findSupplier(text(get('Supplier')), ctx, errors)
    return {
      kind: 'equipment' as const,
      rowNo,
      errors,
      itemTypeId: type?.id ?? '',
      location,
      form: {
        name: text(get('Name')) || type?.name || '',
        brand: text(get('Brand')),
        model: text(get('Model')),
        serialNo: text(get('Serial no')),
        status,
        condition: text(get('Condition')) || 'Good',
        purchaseDate: pd.value,
        purchaseCost: money(get('Purchase cost'), 'Purchase cost', errors),
        warrantyEndDate: wd.value,
        supplierId: sup?.id ?? null,
        supplierName: sup?.id ? sup.name : null,
        notes: text(get('Notes')),
      },
    }
  })
}

export function validateStock(sheet: Sheet, ctx: ImportContext): StockRow[] {
  return records(sheet).map(({ rowNo, get }) => {
    const errors: string[] = []
    const location = findLocation(text(get('Location code')), ctx, errors)
    const type = findType(text(get('Type code')), 'quantity', ctx, errors)
    const catName = text(get('Category'))
    const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()
    const cat =
      type && ctx.categories.find((c) => c.itemTypeId === type.id && norm(c.name) === norm(catName))
    if (type && !catName) errors.push('Category is required')
    else if (type && !cat) errors.push(`${type.name} has no category "${catName}"`)
    else if (cat && !cat.active) errors.push(`Category ${cat.name} is inactive`)
    const q = get('Quantity')
    const quantity = typeof q === 'number' ? q : Number(text(q))
    if (!Number.isInteger(quantity) || quantity < 1)
      errors.push('Quantity must be a whole number of at least 1')
    const pd = normaliseDate(get('Purchase date'))
    if (pd.error) errors.push(`Purchase date: ${pd.error}`)
    const sup = findSupplier(text(get('Supplier')), ctx, errors)
    return {
      kind: 'stock' as const,
      rowNo,
      errors,
      location,
      categoryId: cat?.id ?? '',
      label: type && cat ? `${type.name} ${cat.name}` : catName,
      quantity,
      purchase: {
        date: pd.value,
        cost: money(get('Total cost'), 'Total cost', errors),
        supplier: sup?.name ?? null,
        supplierId: sup?.id ?? null,
      },
      note: text(get('Note')),
    }
  })
}

/** Sheets named Equipment/Stock, or a CSV recognised by its headers. */
export function validateWorkbook(sheets: Sheet[], ctx: ImportContext): ImportRow[] {
  const out: ImportRow[] = []
  for (const s of sheets) {
    const headers = (s.rows[0] ?? []).map(key)
    const looksStock = headers.includes('quantity') && headers.includes('category')
    const looksEquipment = headers.includes('type code') && headers.includes('serial no')
    if (/^stock/i.test(s.name) || (!/^equipment/i.test(s.name) && looksStock))
      out.push(...validateStock(s, ctx))
    else if (/^equipment/i.test(s.name) || looksEquipment) out.push(...validateEquipment(s, ctx))
  }
  return out
}

/**
 * Writes valid rows one at a time through the same transactions the app uses, so every row gets
 * its tag/counter, "Added to system" history and type lock. A row the server rejects is reported,
 * the rest continue.
 * ponytail: sequential, ~0.3 s per row; fine for a one-off import of a few thousand rows.
 */
export async function runImport(rows: ImportRow[], by: Actor, onProgress: (done: number) => void) {
  const failed: { rowNo: number; kind: string; error: string }[] = []
  let done = 0
  for (const r of rows.filter((x) => !x.errors.length)) {
    try {
      if (r.kind === 'equipment') await createAsset(r.form, r.itemTypeId, r.location, by)
      else
        await addStock(
          {
            location: r.location,
            categoryId: r.categoryId,
            quantity: r.quantity,
            purchase: r.purchase,
            note: r.note || 'Imported',
          },
          by,
        )
    } catch (e) {
      failed.push({ rowNo: r.rowNo, kind: r.kind, error: (e as Error).message })
    }
    onProgress(++done)
  }
  return { imported: done - failed.length, failed }
}

/** Template with headers, one example row each, and the codes that exist right now. */
export function templateSheets(ctx: ImportContext): Sheet[] {
  const ind = ctx.types.find((t) => t.trackingMode === 'individual' && t.active)
  const qty = ctx.types.find((t) => t.trackingMode === 'quantity' && t.active)
  const cat = qty && ctx.categories.find((c) => c.itemTypeId === qty.id && c.active)
  const loc = ctx.locations.find((l) => l.active && l.id !== SCRAP_ID)
  return [
    {
      name: 'Equipment',
      rows: [
        [...EQUIPMENT_HEADERS],
        [
          ind?.code ?? 'TM',
          loc?.code ?? 'B1',
          ind?.name ?? 'Treadmill',
          'Life Fitness',
          'T5',
          'SN12345',
          'in use',
          'Good',
          '2025-01-15',
          850000,
          '2027-01-15',
          'ABC Fitness',
          '',
        ],
      ],
    },
    {
      name: 'Stock',
      rows: [
        [...STOCK_HEADERS],
        [
          loc?.code ?? 'B1',
          qty?.code ?? 'DB',
          cat?.name ?? '10 kg',
          10,
          '2025-01-15',
          54000,
          'ABC Fitness',
          'Opening stock',
        ],
      ],
    },
    {
      name: 'Codes',
      rows: [
        ['Kind', 'Code', 'Name', 'Notes'],
        ...ctx.locations
          .filter((l) => l.active && l.id !== SCRAP_ID)
          .map((l) => ['Location', l.code, l.name, ''] as Cell[]),
        ...(ctx.suppliers ?? [])
          .filter((x) => x.active)
          .map((x) => ['Supplier', '', x.name, 'Use the name exactly'] as Cell[]),
        ...ctx.types
          .filter((t) => t.active)
          .map(
            (t) =>
              [
                t.trackingMode === 'individual' ? 'Equipment type' : 'Stock type',
                t.code,
                t.name,
                t.trackingMode === 'quantity'
                  ? 'Categories: ' +
                    ctx.categories
                      .filter((c) => c.itemTypeId === t.id && c.active)
                      .map((c) => c.name)
                      .join(', ')
                  : '',
              ] as Cell[],
          ),
      ],
    },
  ]
}
