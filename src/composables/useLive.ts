import { onScopeDispose, ref, watch, type Ref } from 'vue'
import {
  collection,
  onSnapshot,
  query,
  type QueryConstraint,
  type Unsubscribe,
} from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'

/** Live docs of a collection, newest first. `constraints` returns null when this user may not query. */
export function live<T extends { createdAt: { toDate(): Date } | null }>(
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
