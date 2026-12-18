import { describe, expect, it } from 'vitest'
import {
  addDays,
  fmtDateTime,
  historyText,
  isoDate,
  transferLineText,
  historySheet,
  underWarranty,
} from './format'
import type { Actor, Transfer } from './types'

// 11 Dec 2026 10:45 in Colombo (UTC+5:30)
const at = { toDate: () => new Date('2026-12-11T05:15:00Z') }
const by: Actor = { id: 'u1', name: 'Kasun', role: 'admin' }

describe('format', () => {
  it('formats date-time in Asia/Colombo', () => {
    expect(fmtDateTime(at.toDate())).toBe('11 Dec 2026, 10:45')
  })

  it('formats asset and category transfer history exactly as specified', () => {
    const base = {
      type: 'transfer',
      at,
      by,
      transferId: 't',
      fromLocationName: 'Branch 1',
      toLocationName: 'Branch 3',
    } as const
    expect(historyText({ ...base, transferNo: 'TRF-2026-0001' })).toBe(
      '11 Dec 2026: Transferred from Branch 1 to Branch 3 by Kasun. Ref TRF-2026-0001',
    )
    expect(
      historyText({
        ...base,
        transferNo: 'TRF-2026-0002',
        quantity: 6,
        categoryLabel: 'Dumbbell 10 kg',
      }),
    ).toBe(
      '11 Dec 2026: 6 x Dumbbell 10 kg moved from Branch 1 to Branch 3 by Kasun. Ref TRF-2026-0002',
    )
  })

  it('formats transfers in/out lines exactly as specified', () => {
    const t = { date: at, fromLocationName: 'Branch 1', toLocationName: 'Branch 3' } as Transfer
    const line = {
      kind: 'asset',
      assetId: 'a',
      assetTag: 'PW-TM-014',
      name: 'T',
      itemTypeId: 'tm',
      itemTypeName: 'Treadmill',
    } as const
    expect(transferLineText(t, line, 'out')).toBe(
      '11 Dec 2026: 1 x Treadmill PW-TM-014 sent to Branch 3',
    )
    expect(transferLineText(t, line, 'in')).toBe(
      '11 Dec 2026: 1 x Treadmill PW-TM-014 received from Branch 1',
    )
  })
})

describe('added history', () => {
  it('describes opening stock with note', () => {
    expect(
      historyText({
        type: 'added',
        at,
        by,
        locationName: 'Branch 1',
        quantity: 10,
        note: 'Opening stock',
      }),
    ).toBe('11 Dec 2026: 10 added at Branch 1 by Kasun. Opening stock')
  })
  it('includes purchase details when given', () => {
    const purchase = { date: '2026-12-10', cost: 54000, supplier: 'ABC Fitness' }
    expect(
      historyText({ type: 'added', at, by, locationName: 'Branch 1', quantity: 6, purchase }),
    ).toBe(
      '11 Dec 2026: 6 added at Branch 1 by Kasun. Purchased from ABC Fitness. Cost LKR 54,000.',
    )
  })
  it('describes a new asset', () => {
    expect(historyText({ type: 'added', at, by, locationName: 'Branch 1' })).toBe(
      '11 Dec 2026: Added to system at Branch 1 by Kasun.',
    )
  })
})

describe('linesSummary', () => {
  it('lists the first lines and counts the rest', async () => {
    const { linesSummary } = await import('./format')
    const a = {
      kind: 'asset',
      assetId: 'a',
      assetTag: 'PW-TM-0001',
      name: 'T',
      itemTypeId: 't',
      itemTypeName: 'Treadmill',
    } as const
    const s = {
      kind: 'stock',
      categoryId: 'c',
      categoryName: '10 kg',
      itemTypeId: 'd',
      itemTypeName: 'Dumbbell',
      quantity: 6,
    } as const
    expect(linesSummary([a, s])).toBe('1 x Treadmill PW-TM-0001, 6 x Dumbbell 10 kg')
    expect(linesSummary([a, s, a, a])).toBe('1 x Treadmill PW-TM-0001, 6 x Dumbbell 10 kg +2 more')
  })
})

describe('historySheet', () => {
  it('has a header and one row per entry, newest order kept', () => {
    const at = { toDate: () => new Date('2026-12-11T05:15:00Z') }
    const by = { id: 'u1', name: 'Kasun', role: 'admin' as const }
    const rows = historySheet([{ type: 'added', at, by, locationName: 'Branch 1' } as never])
    expect(rows).toEqual([
      ['Date', 'Event', 'By', 'Role'],
      [
        '11 Dec 2026, 10:45',
        '11 Dec 2026: Added to system at Branch 1 by Kasun.',
        'Kasun',
        'admin',
      ],
    ])
  })
})

describe('repair history text', () => {
  const at = { toDate: () => new Date('2026-12-12T05:15:00Z') }
  const by = { id: 'u1', name: 'Kasun', role: 'admin' as const }
  const base = { type: 'repair', at, by, jobId: 'j', jobNo: 'JOB-2026-0007' } as const
  it('matches the spec wording', () => {
    expect(
      historyText({
        ...base,
        repairer: 'Nimal (Fitness Tech Services)',
        workDone: 'Belt replaced',
        cost: 18500,
      }),
    ).toBe(
      '12 Dec 2026: Repaired by Nimal (Fitness Tech Services). Belt replaced. Cost LKR 18,500. Ref JOB-2026-0007',
    )
  })
  it('handles stock, no cost and a trailing full stop', () => {
    expect(
      historyText({
        ...base,
        repairer: 'Nimal',
        workDone: 'Reglued.',
        cost: null,
        quantity: 2,
        categoryLabel: 'Mirror 6x4 ft',
      }),
    ).toBe('12 Dec 2026: 2 x Mirror 6x4 ft repaired by Nimal. Reglued. Ref JOB-2026-0007')
  })
})

describe('bill history text', () => {
  const at = { toDate: () => new Date('2026-12-12T05:15:00Z') }
  const by = { id: 'u1', name: 'R. Perera', role: 'approver' as const }
  const base = {
    type: 'bill',
    at,
    by,
    billId: 'b',
    billNo: 'BILL-2026-0003',
    supplierName: 'ABC Fitness Supplies',
    approvedBy: 'R. Perera',
    approverDesignation: 'Finance Manager',
  } as const
  it('matches the spec wording', () => {
    expect(historyText(base)).toBe(
      '12 Dec 2026: Purchased from ABC Fitness Supplies. Bill BILL-2026-0003 approved by R. Perera (Finance Manager)',
    )
  })
  it('stock lines say what and where', () => {
    expect(
      historyText({
        ...base,
        quantity: 6,
        categoryLabel: 'Dumbbell 10 kg',
        locationName: 'Branch 1',
        approverDesignation: '',
      }),
    ).toBe(
      '12 Dec 2026: 6 x Dumbbell 10 kg at Branch 1 purchased from ABC Fitness Supplies. Bill BILL-2026-0003 approved by R. Perera',
    )
  })
})

describe('dates and warranty', () => {
  it('formats the Colombo calendar date', () => {
    // 20:00 UTC on 31 Dec is already 1 Jan in Colombo (UTC+5:30)
    expect(isoDate(new Date('2026-12-31T20:00:00Z'))).toBe('2027-01-01')
  })
  it('adds days across months', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
  })
  it('knows when a warranty still runs', () => {
    expect(underWarranty({ warrantyEndDate: '2026-12-18' }, '2026-12-18')).toBe(true)
    expect(underWarranty({ warrantyEndDate: '2026-12-17' }, '2026-12-18')).toBe(false)
    expect(underWarranty({ warrantyEndDate: null }, '2026-12-18')).toBe(false)
  })
})
