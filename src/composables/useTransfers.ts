import { onScopeDispose, ref, watch, type Ref } from 'vue'
import { collection, onSnapshot, query, where, type Unsubscribe } from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'
import type { Transfer } from '@/shared/types'

export type TransferRow = Transfer & { id: string }

/**
 * Live transfers the user may see, newest first, optionally touching one location.
 * Managers must filter by their own locations (rules check locationIds).
 * ponytail: admins load every transfer and filter in the browser; add date-bounded queries
 * with an index if the log grows into the tens of thousands.
 */
export function useTransfers(locationId: Ref<string | undefined>) {
  const auth = useAuth()
  const rows = ref<TransferRow[]>([])
  const loading = ref(true)
  let unsub: Unsubscribe | null = null

  watch(
    () =>
      [
        locationId.value,
        auth.user?.uid,
        auth.hasRole('admin', 'approver'),
        auth.locationIds.join(),
      ] as const,
    ([loc, uid, seesAll]) => {
      unsub?.()
      rows.value = []
      loading.value = true
      if (!uid) return
      const col = collection(db, 'transfers')
      const own = auth.locationIds.slice(0, 30)
      const q = loc
        ? query(col, where('locationIds', 'array-contains-any', [loc]))
        : seesAll
          ? col
          : own.length
            ? query(col, where('locationIds', 'array-contains-any', own))
            : null
      if (!q) return (loading.value = false)
      unsub = onSnapshot(
        q,
        (s) => {
          rows.value = s.docs
            .map((d) => ({ id: d.id, ...(d.data() as Transfer) }))
            .filter((t) => t.date) // skip the instant before the server timestamp lands
            .sort((a, b) => b.date.toDate().getTime() - a.date.toDate().getTime())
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
