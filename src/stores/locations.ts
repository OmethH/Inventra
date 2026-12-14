import { defineStore } from 'pinia'
import { ref } from 'vue'
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore'
import { db } from '@/firebase'
import type { Location } from '@/shared/types'

export type LocationRow = Location & { id: string }

// ponytail: loads all locations (admins). Step 3 adds the manager-scoped query.
export const useLocations = defineStore('locations', () => {
  const list = ref<LocationRow[]>([])
  let started = false
  function start() {
    if (started) return
    started = true
    onSnapshot(query(collection(db, 'locations'), orderBy('name')), (s) => {
      list.value = s.docs.map((d) => ({ id: d.id, ...(d.data() as Location) }))
    })
  }
  const name = (id: string) => list.value.find((l) => l.id === id)?.name ?? id
  return { list, start, name }
})
