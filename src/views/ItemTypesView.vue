<script setup lang="ts">
import { useSaved } from '@/composables/useSaved'
import { computed, ref } from 'vue'
import { useAuth } from '@/stores/auth'
import { useCatalog, type ItemTypeRow } from '@/stores/catalog'
import ItemTypeDialog from '@/components/ItemTypeDialog.vue'

const auth = useAuth()
const catalog = useCatalog()
const search = useSaved('search', '')
const showInactive = useSaved('showInactive', false)
const dialog = ref(false)
const selectedId = ref<string | null>(null)
// Look the type up live so the dialog reflects saves (e.g. category changes, inUse lock).
const selected = computed(() =>
  selectedId.value ? (catalog.type(selectedId.value) ?? null) : null,
)

const rows = computed(() => catalog.types.filter((t) => showInactive.value || t.active))
const headers = [
  { title: 'Name', key: 'name' },
  { title: 'Code', key: 'code' },
  { title: 'Tracking', key: 'trackingMode' },
  { title: 'Categories', key: 'categories', sortable: false },
  { title: 'Status', key: 'active' },
]
const categoryNames = (t: ItemTypeRow) =>
  catalog
    .categoriesOf(t.id)
    .filter((c) => c.active)
    .map((c) => c.name)
    .join(', ')

function openType(t: ItemTypeRow | null) {
  selectedId.value = t?.id ?? null
  dialog.value = true
}
</script>

<template>
  <v-container fluid>
    <div class="page-head">
      <h1 class="text-h5">Item types</h1>
      <v-text-field
        v-model="search"
        prepend-inner-icon="mdi-magnify"
        placeholder="Search"
        density="compact"
        hide-details
        style="max-width: 260px"
      />
      <v-switch v-model="showInactive" label="Show inactive" hide-details density="compact" />
      <v-btn
        v-if="auth.hasRole('super_admin')"
        color="primary"
        prepend-icon="mdi-plus"
        @click="openType(null)"
      >
        Add item type
      </v-btn>
    </div>

    <v-data-table
      :headers="headers"
      :items="rows"
      :search="search"
      item-value="id"
      hover
      @click:row="(_: unknown, { item }: { item: ItemTypeRow }) => openType(item)"
    >
      <template #[`item.trackingMode`]="{ item }">
        {{ item.trackingMode === 'quantity' ? 'Quantity' : 'Individual' }}
        <v-icon
          v-if="item.inUse"
          size="small"
          icon="mdi-lock"
          title="Locked: stock or equipment exists"
        />
      </template>
      <template #[`item.categories`]="{ item }">
        <span class="text-medium-emphasis">{{
          item.trackingMode === 'quantity' ? categoryNames(item) : '—'
        }}</span>
      </template>
      <template #[`item.active`]="{ item }">
        <v-chip :color="item.active ? 'success' : 'grey'" size="small">
          {{ item.active ? 'Active' : 'Inactive' }}
        </v-chip>
      </template>
    </v-data-table>

    <ItemTypeDialog v-model="dialog" :item-type="selected" />
  </v-container>
</template>
