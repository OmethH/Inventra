import type { Ref } from 'vue'
import { where, type QueryConstraint } from 'firebase/firestore'
import { live } from '@/composables/useLive'
import { useAuth } from '@/stores/auth'
import type { StockCheck } from '@/shared/types'

/** Stock checks: admins/approvers all, managers their locations', optionally one location's or open ones. */
export function useStockChecks(filter: Ref<{ locationId?: string; openOnly?: boolean }>) {
  const auth = useAuth()
  return live<StockCheck>('stockChecks', () => {
    const c: QueryConstraint[] = []
    if (filter.value.locationId) c.push(where('locationId', '==', filter.value.locationId))
    if (filter.value.openOnly) c.push(where('status', 'in', ['counting', 'submitted']))
    if (auth.hasRole('admin', 'approver')) return c
    const own = auth.locationIds.slice(0, 30)
    if (!auth.roles.includes('location_manager') || !own.length) return null
    if (filter.value.locationId) return own.includes(filter.value.locationId) ? c : null
    return [...c, where('locationId', 'in', own)]
  })
}
