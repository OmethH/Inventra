import type { HistoryEntry, Transfer, TransferLine } from './types.js'

const TZ = 'Asia/Colombo'
const dateFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
const timeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

/** `11 Dec 2026` */
export const fmtDate = (d: Date) => dateFmt.format(d)
/** `11 Dec 2026, 10:45` */
export const fmtDateTime = (d: Date) => `${fmtDate(d)}, ${timeFmt.format(d)}`
const isoFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }) // en-CA gives YYYY-MM-DD
/** Calendar date in Colombo as `YYYY-MM-DD`. */
export const isoDate = (d: Date = new Date()) => isoFmt.format(d)
/** `YYYY-MM-DD` plus n days (calendar arithmetic, no time zone involved). */
export const addDays = (iso: string, n: number) =>
  new Date(Date.parse(iso + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10)
/** Warranty still running on `today` (YYYY-MM-DD). */
export const underWarranty = (a: { warrantyEndDate: string | null }, today = isoDate()) =>
  !!a.warrantyEndDate && a.warrantyEndDate >= today

/** `LKR 18,500` */
export const fmtLKR = (n: number) =>
  `LKR ${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`

/** `1 x Treadmill PW-TM-014` or `6 x Dumbbell 10 kg` */
export const lineLabel = (l: TransferLine) =>
  l.kind === 'asset'
    ? `1 x ${l.itemTypeName} ${l.assetTag}`
    : `${l.quantity} x ${l.itemTypeName} ${l.categoryName}`

export function historyText(h: HistoryEntry): string {
  const day = fmtDate(h.at.toDate())
  if (h.type === 'added') {
    const qty = h.quantity ? `${h.quantity} added` : 'Added to system'
    const p = h.purchase
    const bought = [
      p?.supplier && `Purchased from ${p.supplier}`,
      p?.cost != null && `Cost ${fmtLKR(p.cost)}`,
    ]
      .filter(Boolean)
      .join('. ')
    return [`${day}: ${qty} at ${h.locationName} by ${h.by.name}.`, bought && bought + '.', h.note]
      .filter(Boolean)
      .join(' ')
  }
  if (h.type === 'bill') {
    const who = h.approverDesignation ? `${h.approvedBy} (${h.approverDesignation})` : h.approvedBy
    const what = h.quantity
      ? `${h.quantity} x ${h.categoryLabel} at ${h.locationName} purchased`
      : 'Purchased'
    return `${day}: ${what} from ${h.supplierName}. Bill ${h.billNo} approved by ${who}`
  }
  if (h.type === 'adjustment') {
    const reason = h.reason.trim().replace(/[.\s]+$/, '')
    const tail = reason ? ` ${h.source === 'receipt' ? 'Note' : 'Reason'}: ${reason}.` : ''
    const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')
    if (h.source === 'stock_check') {
      const what =
        h.result === 'missing'
          ? 'marked missing'
          : h.result === 'found'
            ? 'found again'
            : h.result === 'damaged'
              ? 'reported damaged'
              : `${h.categoryLabel} counted ${h.counted}, expected ${h.expected}, adjusted ${signed(h.delta!)}`
      return `${day}: Stock check ${h.refNo} at ${h.locationName}: ${what}.${tail}`
    }
    const what =
      h.result === 'missing'
        ? 'not received, marked missing'
        : `${h.counted} of ${h.expected} x ${h.categoryLabel} arrived, adjusted ${signed(h.delta!)}`
    return `${day}: Transfer ${h.refNo} received at ${h.locationName}: ${what}.${tail}`
  }
  if (h.type === 'repair') {
    const what = h.quantity ? `${h.quantity} x ${h.categoryLabel} repaired` : 'Repaired'
    const work = h.workDone.trim().replace(/[.\s]+$/, '')
    return [
      `${day}: ${what} by ${h.repairer}.`,
      work && work + '.',
      h.cost != null && `Cost ${fmtLKR(h.cost)}.`,
      `Ref ${h.jobNo}`,
    ]
      .filter(Boolean)
      .join(' ')
  }
  const route = `from ${h.fromLocationName} to ${h.toLocationName} by ${h.by.name}. Ref ${h.transferNo}`
  return h.quantity
    ? `${day}: ${h.quantity} x ${h.categoryLabel} moved ${route}`
    : `${day}: Transferred ${route}`
}

/** Location tabs: `11 Dec 2026: 1 x Treadmill PW-TM-014 sent to Branch 3` */
export function transferLineText(t: Transfer, l: TransferLine, direction: 'in' | 'out'): string {
  const where =
    direction === 'out' ? `sent to ${t.toLocationName}` : `received from ${t.fromLocationName}`
  return `${fmtDate(t.date.toDate())}: ${lineLabel(l)} ${where}`
}

/** Short summary of a transfer's lines for tables: `1 x Treadmill PW-TM-0001, 6 x Dumbbell 10 kg +2 more` */
export function linesSummary(lines: TransferLine[], max = 2) {
  const shown = lines.slice(0, max).map(lineLabel).join(', ')
  return lines.length > max ? `${shown} +${lines.length - max} more` : shown
}

/** A history timeline as spreadsheet rows, header first. */
export const historySheet = (entries: HistoryEntry[]) => [
  ['Date', 'Event', 'By', 'Role'],
  ...entries.map((h) => [fmtDateTime(h.at.toDate()), historyText(h), h.by.name, h.by.role]),
]
