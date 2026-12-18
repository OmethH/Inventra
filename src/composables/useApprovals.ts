import type { Ref } from 'vue'
import { where, type QueryConstraint } from 'firebase/firestore'
import { live } from '@/composables/useLive'
import { useAuth } from '@/stores/auth'
import type { Bill, DisposalRequest } from '@/shared/types'

export type BillRow = Bill & { id: string }
export type DisposalRow = DisposalRequest & { id: string }

/** Bills (admins and approvers only), optionally one supplier's.
 * ponytail: loads all bills and filters in the browser; add date-bounded queries past ~10k bills. */
export function useBills(filter: Ref<{ supplierId?: string; pendingOnly?: boolean }>) {
  const auth = useAuth()
  return live<Bill>('bills', () => {
    if (!auth.hasRole('admin', 'approver')) return null
    const c: QueryConstraint[] = []
    if (filter.value.supplierId) c.push(where('supplierId', '==', filter.value.supplierId))
    if (filter.value.pendingOnly) c.push(where('status', '==', 'pending_approval'))
    return c
  })
}

/** Disposal requests: admins/approvers all, managers their locations', optionally one asset's. */
export function useDisposals(filter: Ref<{ assetId?: string; pendingOnly?: boolean }>) {
  const auth = useAuth()
  return live<DisposalRequest>('disposals', () => {
    const c: QueryConstraint[] = []
    if (filter.value.assetId) c.push(where('assetId', '==', filter.value.assetId))
    if (filter.value.pendingOnly) c.push(where('status', '==', 'pending'))
    if (auth.hasRole('admin', 'approver')) return c
    const own = auth.locationIds.slice(0, 30)
    if (!auth.roles.includes('location_manager') || !own.length) return null
    return [...c, where('fromLocationId', 'in', own)]
  })
}
