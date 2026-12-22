<script setup lang="ts">
import SelectAll from '@/components/SelectAll.vue'
import { useSaved } from '@/composables/useSaved'
import { useDisposals } from '@/composables/useApprovals'
import ExportMenu from '@/components/ExportMenu.vue'
import { ASSET_STATUS_LABELS as STATUS_TEXT } from '@/shared/types'
import { computed, ref, toRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAssets, type AssetRow } from '@/composables/useAssets'
import { useCatalog } from '@/stores/catalog'
import { useLocations } from '@/stores/locations'
import { useAuth } from '@/stores/auth'
import { ASSET_STATUS_LABELS, type AssetStatus } from '@/shared/types'

const props = defineProps<{ locationId?: string }>()
const router = useRouter()
const catalog = useCatalog()
const locations = useLocations()
const { rows, loading } = useAssets(toRef(props, 'locationId'))
const auth = useAuth()
// QR labels (Phase 4 B): the ticked machines, or every machine in the list.
const selected = ref<string[]>([])
const printLabels = () =>
  router.push({
    path: '/labels',
    query: {
      ids: (selected.value.length ? selected.value : filtered.value.map((a) => a.id)).join(','),
    },
  })

// ?q= comes from the top-bar search and wins over the saved search.
const route = useRoute()
const search = useSaved('search', '')
if (route.query.q !== undefined) search.value = String(route.query.q)
watch(
  () => route.query.q,
  (q) => (search.value = String(q ?? '')),
)
watch(search, (q) => {
  if (props.locationId || q === String(route.query.q ?? '')) return
  router.replace({ query: { ...route.query, q: q || undefined, focus: undefined } })
})
const typeFilter = useSaved<string[]>('typeFilter', [])
const locationFilter = useSaved<string[]>('locationFilter', [])
const statusFilter = useSaved<AssetStatus[]>('statusFilter', [
  'in_use',
  'under_repair',
  'in_storage',
  'missing',
])

const typeItems = computed(() =>
  catalog.types
    .filter((t) => t.trackingMode === 'individual')
    .map((t) => ({ title: t.name, value: t.id })),
)
const locationItems = computed(() => locations.list.map((l) => ({ title: l.name, value: l.id })))
const statusItems = Object.entries(ASSET_STATUS_LABELS).map(([value, title]) => ({ title, value }))

/** The filtered rows; exported for Step 9 (CSV/Excel of the current view). */
const filtered = computed(() =>
  rows.value
    .filter(
      (a) =>
        (!typeFilter.value.length || typeFilter.value.includes(a.itemTypeId)) &&
        (!locationFilter.value.length || locationFilter.value.includes(a.locationId)) &&
        (!statusFilter.value.length || statusFilter.value.includes(a.status)),
    )
    .sort((a, b) => a.assetTag.localeCompare(b.assetTag)),
)
defineExpose({ filtered })
const { rows: pending } = useDisposals(computed(() => ({ pendingOnly: true })))
const pendingIds = computed(() => new Set(pending.value.map((d) => d.assetId)))
const exportRows = () => [
  [
    'Tag',
    'Type',
    'Name',
    'Brand',
    'Model',
    'Serial no',
    'Location',
    'Status',
    'Condition',
    'Purchase date',
    'Purchase cost (LKR)',
    'Warranty end',
    'Supplier',
    'Notes',
  ],
  ...filtered.value.map((a) => [
    a.assetTag,
    a.itemTypeName,
    a.name,
    a.brand,
    a.model,
    a.serialNo,
    a.locationName,
    STATUS_TEXT[a.status],
    a.condition,
    a.purchaseDate,
    a.purchaseCost,
    a.warrantyEndDate,
    a.supplierName ?? a.supplierId,
    a.notes,
  ]),
]

const headers = computed(() => [
  { title: 'Tag', key: 'assetTag' },
  { title: 'Type', key: 'itemTypeId' },
  { title: 'Name', key: 'name' },
  { title: 'Brand / model', key: 'brand' },
  { title: 'Serial', key: 'serialNo' },
  ...(props.locationId ? [] : [{ title: 'Location', key: 'locationName' }]),
  { title: 'Status', key: 'status' },
])
const statusColor: Record<AssetStatus, string> = {
  in_use: 'success',
  under_repair: 'warning',
  in_storage: 'info',
  missing: 'error',
  scrapped: 'grey',
  sold: 'grey',
}
// Search across what people actually type: tag, name, brand, model, serial.
const searchFilter = (_: unknown, q: string, item?: { raw: AssetRow }) => {
  const a = item?.raw
  const s = q.toLowerCase()
  return (
    !!a &&
    [a.assetTag, a.name, a.brand, a.model, a.serialNo].some((v) => v?.toLowerCase().includes(s))
  )
}
</script>

<template>
  <div>
    <div class="d-flex flex-wrap ga-2 mb-2">
      <v-text-field
        v-model="search"
        prepend-inner-icon="mdi-magnify"
        placeholder="Search tag, name, brand, serial"
        aria-label="Search equipment"
        :autofocus="route.query.focus === '1'"
        density="compact"
        hide-details
        style="min-width: 220px; max-width: 320px"
      />
      <v-select
        v-model="typeFilter"
        :items="typeItems"
        label="Type"
        multiple
        density="compact"
        hide-details
        clearable
        style="min-width: 160px; max-width: 240px"
      >
        <template #prepend-item><SelectAll v-model="typeFilter" :items="typeItems" /></template>
      </v-select>
      <v-select
        v-if="!locationId"
        v-model="locationFilter"
        :items="locationItems"
        label="Location"
        multiple
        density="compact"
        hide-details
        clearable
        style="min-width: 160px; max-width: 240px"
      >
        <template #prepend-item
          ><SelectAll v-model="locationFilter" :items="locationItems"
        /></template>
      </v-select>
      <v-select
        v-model="statusFilter"
        :items="statusItems"
        label="Status"
        multiple
        density="compact"
        hide-details
        clearable
        style="min-width: 160px; max-width: 280px"
      >
        <template #prepend-item><SelectAll v-model="statusFilter" :items="statusItems" /></template>
      </v-select>
      <ExportMenu name="equipment" :rows="exportRows" />
      <v-btn
        v-if="auth.hasRole('admin')"
        variant="tonal"
        prepend-icon="mdi-qrcode"
        :disabled="!filtered.length"
        @click="printLabels"
        >{{ selected.length ? `Labels (${selected.length})` : 'Labels' }}</v-btn
      >
      <slot name="actions" />
    </div>
    <v-data-table
      v-model="selected"
      :headers="headers"
      :items="filtered"
      :search="search"
      :custom-filter="searchFilter"
      :loading="loading"
      item-value="id"
      hover
      :show-select="auth.hasRole('admin')"
      @click:row="
        (_: unknown, { item }: { item: AssetRow }) => router.push(`/equipment/${item.id}`)
      "
    >
      <template #[`item.assetTag`]="{ item }">
        <router-link
          :to="`/equipment/${item.id}`"
          class="text-high-emphasis font-weight-medium"
          @click.stop
          >{{ item.assetTag }}</router-link
        >
      </template>
      <template #[`item.itemTypeId`]="{ item }">{{
        catalog.type(item.itemTypeId)?.name ?? item.itemTypeName
      }}</template>
      <template #[`item.brand`]="{ item }">{{
        [item.brand, item.model].filter(Boolean).join(' ')
      }}</template>
      <template #[`item.status`]="{ item }">
        <v-chip :color="statusColor[item.status]" size="small">{{
          ASSET_STATUS_LABELS[item.status]
        }}</v-chip>
        <v-chip v-if="item.transit" size="x-small" color="info" class="ml-1">In transit</v-chip>
        <v-chip v-if="pendingIds.has(item.id)" size="x-small" color="warning" class="ml-1">
          Disposal pending
        </v-chip>
      </template>
      <template #no-data>No equipment matches.</template>
    </v-data-table>
  </div>
</template>
