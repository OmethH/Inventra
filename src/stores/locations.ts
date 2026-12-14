import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { collection, doc, onSnapshot, orderBy, query, type Unsubscribe } from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'
import type { Location } from '@/shared/types'

export type LocationRow = Location & { id: string }

/** Locations the signed-in user may see: all for admins/approvers, their own for everyone else. */
export const useLocations = defineStore('locations', () => {
  const auth = useAuth()
  const byId = ref<Record<string, LocationRow>>({})
  let unsubs: Unsubscribe[] = []

  function stop() {
    unsubs.forEach((u) => u())
    unsubs = []
    byId.value = {}
  }

  // Restart whenever the user or their access changes (sign-out, role/location edits).
  watch(
    () => [auth.user?.uid, auth.hasRole('admin', 'approver'), auth.locationIds.join()] as const,
    ([uid, seesAll]) => {
      stop()
      if (!uid || !auth.profile) return
      const put = (id: string, data: Location | undefined) => {
        const next = { ...byId.value }
        if (data) next[id] = { id, ...data }
        else delete next[id]
        byId.value = next
      }
      if (seesAll) {
        unsubs.push(
          onSnapshot(query(collection(db, 'locations'), orderBy('name')), (s) => {
            byId.value = Object.fromEntries(
              s.docs.map((d) => [d.id, { id: d.id, ...(d.data() as Location) }]),
            )
          }),
        )
      } else {
        // Rules allow get() on own locations; one listener each (a user has a handful).
        for (const id of auth.locationIds) {
          unsubs.push(
            onSnapshot(doc(db, 'locations', id), (d) => put(id, d.data() as Location | undefined)),
          )
        }
      }
    },
    { immediate: true },
  )

  const list = computed(() =>
    Object.values(byId.value).sort((a, b) => a.name.localeCompare(b.name)),
  )
  const name = (id: string) => byId.value[id]?.name ?? id
  return { list, byId, name }
})
