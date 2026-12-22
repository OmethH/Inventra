<script setup lang="ts">
import SelectAll from '@/components/SelectAll.vue'
import { useSaved } from '@/composables/useSaved'
import ExportMenu from '@/components/ExportMenu.vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '@/stores/auth'
import { useCatalog } from '@/stores/catalog'
import { useLocations } from '@/stores/locations'
import { useStock } from '@/composables/useAssets'
import { buildMatrix } from '@/services/stock'
import AddStockDialog from '@/components/AddStockDialog.vue'

const auth = useAuth()
const catalog = useCatalog()
const locations = useLocations()
const router = useRouter()
const { rows: stock, loading } = useStock(ref(undefined))
const dialog = ref(false)
const typeFilter = useSaved<string[]>('typeFilter', [])

const typeItems = computed(() =>
  catalog.types
    .filter((t) => t.trackingMode === 'quantity')
    .map((t) => ({ title: t.name, value: t.id })),
)
const matrix = computed(() =>
  buildMatrix(
    catalog.types.filter((t) => !typeFilter.value.length || typeFilter.value.includes(t.id)),
    catalog.categories,
    stock.value,
  ),
)
// Active locations, plus any inactive/system location that still holds stock (e.g. Scrap).
const columns = computed(() => {
  const holding = new Set(stock.value.filter((s) => s.quantity > 0).map((s) => s.locationId))
  return locations.list.filter((l) => holding.has(l.id) || (l.active && l.type !== 'scrap'))
})
/** For Step 9 exports. */
defineExpose({ matrix, columns })
const exportRows = () => [
  ['Type', 'Category', ...columns.value.map((l) => l.name), 'Total'],
  ...matrix.value.map((r) => [
    r.typeName,
    r.categoryName,
    ...columns.value.map((l) => r.qty[l.id] ?? 0),
    r.total,
  ]),
]
</script>

<template>
  <v-container fluid>
    <div class="page-head">
      <h1 class="text-h5">Stock</h1>
      <v-select
        v-model="typeFilter"
        :items="typeItems"
        label="Type"
        multiple
        clearable
        density="compact"
        hide-details
        style="min-width: 180px; max-width: 320px"
      >
        <template #prepend-item><SelectAll v-model="typeFilter" :items="typeItems" /></template>
      </v-select>
      <ExportMenu name="stock" :rows="exportRows" />
      <v-btn
        v-if="auth.hasRole('admin')"
        color="primary"
        prepend-icon="mdi-plus"
        @click="dialog = true"
      >
        Add stock
      </v-btn>
    </div>

    <v-progress-linear v-if="loading" indeterminate />
    <v-card v-else variant="outlined">
      <v-table density="compact" fixed-header height="70vh" class="matrix">
        <thead>
          <tr>
            <th class="sticky">Category</th>
            <th v-for="l in columns" :key="l.id" class="text-end">{{ l.name }}</th>
            <th class="text-end">Total</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="r in matrix"
            :key="r.categoryId"
            class="cursor-pointer"
            @click="router.push(`/stock/categories/${r.categoryId}`)"
          >
            <td class="sticky">
              <span class="text-medium-emphasis">{{ r.typeName }}</span> {{ r.categoryName }}
            </td>
            <td
              v-for="l in columns"
              :key="l.id"
              class="text-end"
              :class="{ 'text-disabled': !r.qty[l.id] }"
            >
              {{ r.qty[l.id] ?? 0 }}
            </td>
            <td class="text-end font-weight-bold">{{ r.total }}</td>
          </tr>
          <tr v-if="!matrix.length">
            <td :colspan="columns.length + 2" class="text-medium-emphasis">
              No quantity-tracked categories yet. Add them under Item types.
            </td>
          </tr>
        </tbody>
      </v-table>
    </v-card>

    <AddStockDialog v-model="dialog" />
  </v-container>
</template>

<style scoped>
/* keep the category column visible while scrolling across many branches on a phone */
.matrix .sticky {
  position: sticky;
  left: 0;
  background: rgb(var(--v-theme-surface));
  z-index: 1;
  white-space: nowrap;
}
/* Phones: the category column may wrap, so at least two branch columns stay in view. */
@media (max-width: 599.98px) {
  .matrix .sticky {
    white-space: normal;
    min-width: 120px;
    max-width: 42vw;
  }
}
</style>
