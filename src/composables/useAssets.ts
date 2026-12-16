import { onScopeDispose, ref, watch, type Ref } from 'vue'
import { collection, onSnapshot, query, where, type Unsubscribe } from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'
import type { Asset } from '@/shared/types'

export type AssetRow = Asset & { id: string }

/**
 * Live assets the user may see, optionally for one location.
 * ponytail: admins load every asset and filter in the browser; fine for a few thousand.
 * Move filters into the query (and add indexes) if the register grows past that.
 */
export function useAssets(locationId: Ref<string | undefined>) {
  const auth = useAuth()
  const rows = ref<AssetRow[]>([])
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
      const col = collection(db, 'assets')
      // Managers must constrain the query to their own locations, or the rules reject it.
      const own = auth.locationIds.slice(0, 30) // Firestore 'in' limit
      const q = loc
        ? query(col, where('locationId', '==', loc))
        : seesAll
          ? col
          : own.length
            ? query(col, where('locationId', 'in', own))
            : null
      if (!q) return (loading.value = false)
      unsub = onSnapshot(
        q,
        (s) => {
          rows.value = s.docs.map((d) => ({ id: d.id, ...(d.data() as Asset) }))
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
