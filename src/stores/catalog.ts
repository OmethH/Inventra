import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { collection, onSnapshot, type Unsubscribe } from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'
import type { Category, ItemType } from '@/shared/types'

export type ItemTypeRow = ItemType & { id: string }
export type CategoryRow = Category & { id: string }

/** Item types and categories: small, read by every active user, kept live. */
export const useCatalog = defineStore('catalog', () => {
  const auth = useAuth()
  const types = ref<ItemTypeRow[]>([])
  const categories = ref<CategoryRow[]>([])
  let unsubs: Unsubscribe[] = []

  watch(
    () => (auth.profile?.active ? auth.user?.uid : null),
    (uid) => {
      unsubs.forEach((u) => u())
      unsubs = []
      types.value = []
      categories.value = []
      if (!uid) return
      unsubs.push(
        onSnapshot(collection(db, 'itemTypes'), (s) => {
          types.value = s.docs
            .map((d) => ({ id: d.id, ...(d.data() as ItemType) }))
            .sort((a, b) => a.name.localeCompare(b.name))
        }),
        onSnapshot(collection(db, 'categories'), (s) => {
          categories.value = s.docs
            .map((d) => ({ id: d.id, ...(d.data() as Category) }))
            .sort((a, b) => a.sortOrder - b.sortOrder)
        }),
      )
    },
    { immediate: true },
  )

  const type = (id: string) => types.value.find((t) => t.id === id)
  const categoriesOf = (typeId: string) => categories.value.filter((c) => c.itemTypeId === typeId)
  const activeTypes = computed(() => types.value.filter((t) => t.active))
  return { types, categories, type, categoriesOf, activeTypes }
})
