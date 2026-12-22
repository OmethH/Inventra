<script setup lang="ts">
import { useSaved } from '@/composables/useSaved'
import ExportMenu from '@/components/ExportMenu.vue'
import { computed, toRef } from 'vue'
import { useRouter } from 'vue-router'
import { useStock, type StockRow } from '@/composables/useAssets'
import { useCatalog } from '@/stores/catalog'

/** Stock at one location: type, category, quantity. */
const props = defineProps<{ locationId: string }>()
const router = useRouter()
const catalog = useCatalog()
const { rows, loading } = useStock(toRef(props, 'locationId'))
const search = useSaved('search', '')
const showEmpty = useSaved('showEmpty', false)

const order = (id: string) => catalog.categories.find((c) => c.id === id)?.sortOrder ?? 0
const filtered = computed(() =>
  rows.value
    .filter((s) => showEmpty.value || s.quantity > 0)
    .map((s) => ({
      ...s,
      // live names, in case a type or category was renamed after the stock doc was written
      typeName: catalog.type(s.itemTypeId)?.name ?? s.itemTypeName,
      catName: catalog.categories.find((c) => c.id === s.categoryId)?.name ?? s.categoryName,
    }))
    .filter(
      (s) =>
        !search.value ||
        `${s.typeName} ${s.catName}`.toLowerCase().includes(search.value.toLowerCase()),
    )
    .sort(
      (a, b) => a.typeName.localeCompare(b.typeName) || order(a.categoryId) - order(b.categoryId),
    ),
)
defineExpose({ filtered })
const exportRows = () => [
  ['Location', 'Type', 'Category', 'Quantity'],
  ...filtered.value.map((s) => [s.locationName, s.typeName, s.catName, s.quantity]),
]
const headers = [
  { title: 'Type', key: 'typeName' },
  { title: 'Category', key: 'catName' },
  { title: 'Quantity', key: 'quantity', align: 'end' as const },
]
</script>

<template>
  <div>
    <div class="d-flex flex-wrap align-center ga-2 mb-2">
      <v-text-field
        v-model="search"
        prepend-inner-icon="mdi-magnify"
        placeholder="Search"
        density="compact"
        hide-details
        style="max-width: 260px"
      />
      <v-switch v-model="showEmpty" label="Show zero quantities" density="compact" hide-details />
      <ExportMenu name="stock" :rows="exportRows" />
      <slot name="actions" />
    </div>
    <v-data-table
      :headers="headers"
      :items="filtered"
      :loading="loading"
      item-value="id"
      hover
      @click:row="
        (_: unknown, { item }: { item: StockRow }) =>
          router.push(`/stock/categories/${item.categoryId}`)
      "
    >
      <template #no-data>No stock items.</template>
    </v-data-table>
  </div>
</template>
