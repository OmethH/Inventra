import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { collection, onSnapshot, type Unsubscribe } from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'
import type { Supplier } from '@/shared/types'

export type SupplierRow = Supplier & { id: string }

/** Supplier directory: small, read by every active user, kept live. */
export const useSuppliers = defineStore('suppliers', () => {
  const auth = useAuth()
  const list = ref<SupplierRow[]>([])
  let unsub: Unsubscribe | null = null
  watch(
    () => (auth.profile?.active ? auth.user?.uid : null),
    (uid) => {
      unsub?.()
      list.value = []
      if (!uid) return
      unsub = onSnapshot(
        collection(db, 'suppliers'),
        (s) =>
          (list.value = s.docs
            .map((d) => ({ id: d.id, ...(d.data() as Supplier) }))
            .sort((a, b) => a.name.localeCompare(b.name))),
        () => (list.value = []),
      )
    },
    { immediate: true },
  )
  const byId = computed(() => Object.fromEntries(list.value.map((s) => [s.id, s])))
  const active = computed(() => list.value.filter((s) => s.active))
  return { list, byId, active }
})
