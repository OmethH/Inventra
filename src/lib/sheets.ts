// Reading and writing spreadsheets (xlsx via exceljs, loaded on demand) and CSV (built in).
export type Cell = string | number | boolean | Date | null
export type Sheet = { name: string; rows: Cell[][] }

/** RFC 4180-style CSV: quoted fields, doubled quotes, commas/newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  const src = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        field += '"'
        i++
      } else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (field || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ''))
}

const csvField = (v: Cell) => {
  const s = v instanceof Date ? v.toISOString().slice(0, 10) : v == null ? '' : String(v)
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
/** CSV text with a BOM so Excel opens UTF-8 (e.g. Sinhala/Tamil names) correctly. */
export const toCsv = (rows: Cell[][]) =>
  '\uFEFF' + rows.map((r) => r.map(csvField).join(',')).join('\r\n')

/** Reads every sheet of an .xlsx, or the single table of a .csv. */
export async function readSpreadsheet(file: File): Promise<Sheet[]> {
  if (/\.csv$/i.test(file.name)) return [{ name: 'CSV', rows: parseCsv(await file.text()) }]
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  return wb.worksheets.map((ws) => {
    const rows: Cell[][] = []
    ws.eachRow({ includeEmpty: false }, (r) => {
      const vals = (r.values as unknown[]).slice(1) // exceljs rows are 1-based
      rows.push(vals.map(cellValue))
    })
    return { name: ws.name, rows }
  })
}

/** Flattens exceljs rich values (formulas, hyperlinks, rich text) to plain values. */
function cellValue(v: unknown): Cell {
  if (v == null) return null
  if (v instanceof Date || typeof v !== 'object') return v as Cell
  const o = v as { result?: unknown; text?: unknown; richText?: { text: string }[] }
  if (o.richText) return o.richText.map((t) => t.text).join('')
  if (o.result !== undefined) return cellValue(o.result)
  if (o.text !== undefined) return String(o.text)
  return String(v)
}

/** Builds an .xlsx with one sheet per entry (bold, frozen header row) and downloads it. */
export async function downloadXlsx(filename: string, sheets: Sheet[]) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] })
    s.rows.forEach((r) => ws.addRow(r))
    ws.getRow(1).font = { bold: true }
    ws.columns.forEach(
      (c) =>
        (c.width = Math.min(
          50,
          Math.max(10, ...(c.values ?? []).map((v) => String(v ?? '').length + 2)),
        )),
    )
  }
  download(
    filename,
    new Blob([await wb.xlsx.writeBuffer()], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  )
}

export const downloadCsv = (filename: string, rows: Cell[][]) =>
  download(filename, new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }))

function download(filename: string, blob: Blob) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** `inventra-equipment-2026-12-18` */
export const exportName = (what: string) =>
  `inventra-${what}-${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date())}`

const esc = (v: Cell) =>
  String(v instanceof Date ? v.toLocaleString('en-GB') : (v ?? '')).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!,
  )
/** "PDF": a print-ready table in a new tab; the browser's print dialog saves it as PDF.
 * ponytail: no PDF library; add one (e.g. jsPDF) only if unattended PDF files are needed. */
export function printTable(title: string, rows: Cell[][]) {
  const [head = [], ...body] = rows
  const w = window.open('', '_blank')
  if (!w) throw new Error('Allow pop-ups for this site to export PDF.')
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font:12px system-ui,sans-serif;margin:16px}h1{font-size:16px;margin:0 0 4px}
p{color:#555;margin:0 0 12px}table{border-collapse:collapse;width:100%}
th,td{border:1px solid #ccc;padding:4px 6px;text-align:left;vertical-align:top}
th{background:#f3f3f3}tr{break-inside:avoid}@page{size:A4 landscape;margin:12mm}</style></head><body>
<h1>Power World: ${esc(title)}</h1><p>Printed ${esc(new Date())}</p><table><thead><tr>${head
    .map((h) => `<th>${esc(h)}</th>`)
    .join('')}</tr></thead><tbody>${body
    .map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`)
    .join('')}</tbody></table></body></html>`)
  w.document.close()
  w.focus()
  w.print()
}
