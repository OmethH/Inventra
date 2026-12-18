import { onScopeDispose, ref, watch, type Ref } from 'vue'
import { collection, onSnapshot, query, where, type Unsubscribe } from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'

/**
 * Live docs of a collection that has a `locationId` field, limited to what the user may see,
 * optionally for one location. Admins/approvers get everything; others must query their own
 * locations or the rules reject the query.
 * ponytail: admins load the whole collection and filter in the browser; fine for a few thousand
 * docs. Move filters into queries (with indexes) if it grows past that.
 */
export function useScoped<T>(name: 'assets' | 'stock', locationId: Ref<string | undefined>) {
  const auth = useAuth()
  const rows = ref<(T & { id: string })[]>([]) as Ref<(T & { id: string })[]>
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
      const col = collection(db, name)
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
          rows.value = s.docs.map((d) => ({ id: d.id, ...(d.data() as T) }))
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
