import { onScopeDispose, ref, watch, type Ref } from 'vue'
import {
  collection,
  onSnapshot,
  query,
  where,
  type QueryConstraint,
  type Unsubscribe,
} from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'
import type { Bill, DisposalRequest } from '@/shared/types'

export type BillRow = Bill & { id: string }
export type DisposalRow = DisposalRequest & { id: string }

function live<T extends { createdAt: { toDate(): Date } | null }>(
  name: string,
  constraints: () => QueryConstraint[] | null, // null = this user may not query
) {
  const auth = useAuth()
  const rows = ref<(T & { id: string })[]>([]) as Ref<(T & { id: string })[]>
  const loading = ref(true)
  let unsub: Unsubscribe | null = null
  watch(
    () => [
      auth.user?.uid,
      auth.roles.join(),
      auth.locationIds.join(),
      JSON.stringify(constraints()),
    ],
    () => {
      unsub?.()
      rows.value = []
      const c = auth.user ? constraints() : null
      if (!c) return (loading.value = false)
      loading.value = true
      unsub = onSnapshot(
        query(collection(db, name), ...c),
        (s) => {
          rows.value = s.docs
            .map((d) => ({ id: d.id, ...(d.data() as T) }))
            .filter((r) => r.createdAt)
            .sort((a, b) => b.createdAt!.toDate().getTime() - a.createdAt!.toDate().getTime())
          loading.value = false
        },
        () => (loading.value = false),
      )
    },
    { immediate: true },
  )
  onScopeDispose(() => unsub?.())
  return { rows, loading }
}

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
