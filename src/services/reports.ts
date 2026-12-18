import type { Asset, Job } from '@/shared/types'

/** Repair cost to date per asset: closed jobs' costs. */
export function repairCosts(jobs: Pick<Job, 'assetId' | 'status' | 'cost'>[]) {
  const m = new Map<string, number>()
  for (const j of jobs)
    if (j.assetId && j.status === 'closed' && j.cost)
      m.set(j.assetId, (m.get(j.assetId) ?? 0) + j.cost)
  return m
}

/** Whole years from purchase to `today` (YYYY-MM-DD), or null without a purchase date. */
export function ageYears(purchaseDate: string | null, today: string) {
  if (!purchaseDate) return null
  const [y1, m1, d1] = purchaseDate.split('-').map(Number)
  const [y2, m2, d2] = today.split('-').map(Number)
  return Math.max(0, y2 - y1 - (m2 < m1 || (m2 === m1 && d2 < d1) ? 1 : 0))
}

/** Repair costs have passed `pct`% of the purchase cost: consider replacing it. */
export const shouldReplace = (a: Pick<Asset, 'purchaseCost'>, repairCost: number, pct: number) =>
  !!a.purchaseCost && repairCost > (a.purchaseCost * pct) / 100

/** Counts per key, biggest first. */
export function countBy<T>(rows: T[], key: (r: T) => string) {
  const m = new Map<string, number>()
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + 1)
  return [...m.entries()].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n)
}
