<script setup lang="ts">
import { useSaved } from '@/composables/useSaved'
import { receiptShort } from '@/services/transfers'
import ExportMenu from '@/components/ExportMenu.vue'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuth } from '@/stores/auth'
import { useLocations } from '@/stores/locations'
import { useCatalog } from '@/stores/catalog'
import { useTransfers, type TransferRow } from '@/composables/useTransfers'
import TransferDialog from '@/components/TransferDialog.vue'
import TransferDetailDialog from '@/components/TransferDetailDialog.vue'
import { fmtDate, fmtDateTime, lineLabel, linesSummary } from '@/shared/format'

const auth = useAuth()
const locations = useLocations()
const catalog = useCatalog()
const { rows, loading } = useTransfers(ref(undefined))

const dateFrom = useSaved<string | null>('dateFrom', null)
const dateTo = useSaved<string | null>('dateTo', null)
const locationFilter = useSaved<string | null>('locationFilter', null)
const typeFilter = useSaved<string | null>('typeFilter', null)
const userFilter = useSaved<string | null>('userFilter', null)
const search = useSaved('search', '')

// Dates are compared as Colombo calendar days (YYYY-MM-DD).
const day = (t: TransferRow) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(t.date.toDate())
const filtered = computed(() =>
  rows.value.filter(
    (t) =>
      (!dateFrom.value || day(t) >= dateFrom.value) &&
      (!dateTo.value || day(t) <= dateTo.value) &&
      (!locationFilter.value || t.locationIds.includes(locationFilter.value)) &&
      (!typeFilter.value || t.itemTypeIds.includes(typeFilter.value)) &&
      (!userFilter.value || t.createdBy.id === userFilter.value) &&
      (!search.value ||
        [
          t.transferNo,
          t.fromLocationName,
          t.toLocationName,
          t.createdBy.name,
          t.reason,
          linesSummary(t.lines),
        ]
          .join(' ')
          .toLowerCase()
          .includes(search.value.toLowerCase())),
  ),
)
defineExpose({ filtered })
const exportRows = () => [
  ['No', 'Date', 'From', 'To', 'Item', 'Qty', 'Reason', 'By', 'Status', 'Disposal'],
  ...filtered.value.flatMap((t) =>
    t.lines.map((l) => [
      t.transferNo,
      fmtDateTime(t.date.toDate()),
      t.fromLocationName,
      t.toLocationName,
      lineLabel(l),
      l.kind === 'stock' ? l.quantity : 1,
      t.reason,
      t.createdBy.name,
      t.status === 'in_transit'
        ? 'In transit'
        : t.reversedBy
          ? `Reversed by ${t.reversedBy.transferNo}`
          : t.reversalOf
            ? `Reverses ${t.reversalOf.transferNo}`
            : 'Completed',
      t.disposal ? t.disposal.outcome : '',
    ]),
  ),
]
const users = computed(() => {
  const seen = new Map(rows.value.map((t) => [t.createdBy.id, t.createdBy.name]))
  return [...seen].map(([value, title]) => ({ title, value }))
})
const headers = [
  { title: 'No', key: 'transferNo' },
  { title: 'Date', key: 'date' },
  { title: 'Item(s)', key: 'lines', sortable: false },
  { title: 'Qty', key: 'totalQty', align: 'end' as const },
  { title: 'From', key: 'fromLocationName' },
  { title: 'To', key: 'toLocationName' },
  { title: 'By', key: 'createdBy.name' },
  { title: 'Status', key: 'status' },
]

const newDialog = ref(false)
const detailDialog = ref(false)
const selectedId = ref<string | null>(null)
const selected = computed(() => rows.value.find((t) => t.id === selectedId.value) ?? null)
// /transfers?open=<id> (links from notifications) opens that transfer.
const route = useRoute()
const router = useRouter()
watch(
  () => route.query.new,
  (n) => {
    if (n !== '1') return
    if (auth.hasRole('admin')) newDialog.value = true
    // Drop ?new=1 so the sidebar's New transfer opens the dialog again next time.
    router.replace({ query: { ...route.query, new: undefined } })
  },
  { immediate: true },
)
watch(
  () => [route.query.open, rows.value.length] as const,
  ([id]) => {
    if (typeof id === 'string' && rows.value.some((t) => t.id === id) && selectedId.value !== id)
      show(id)
  },
  { immediate: true },
)
function show(id: string) {
  selectedId.value = id
  detailDialog.value = true
}
</script>

<template>
  <v-container fluid>
    <div class="page-head">
      <h1 class="text-h5">Transfers</h1>
      <ExportMenu name="transfers" :rows="exportRows" />
      <v-btn
        v-if="auth.hasRole('admin')"
        color="primary"
        prepend-icon="mdi-swap-horizontal"
        @click="newDialog = true"
      >
        New transfer
      </v-btn>
    </div>
    <div class="d-flex flex-wrap ga-2 mb-2">
      <v-text-field
        v-model="search"
        prepend-inner-icon="mdi-magnify"
        placeholder="Search"
        aria-label="Search transfers"
        density="compact"
        hide-details
        style="max-width: 220px"
      />
      <v-text-field
        v-model="dateFrom"
        type="date"
        label="From date"
        density="compact"
        hide-details
        style="max-width: 170px"
      />
      <v-text-field
        v-model="dateTo"
        type="date"
        label="To date"
        density="compact"
        hide-details
        style="max-width: 170px"
      />
      <v-select
        v-model="locationFilter"
        :items="locations.list.map((l) => ({ title: l.name, value: l.id }))"
        label="Location"
        clearable
        density="compact"
        hide-details
        style="max-width: 200px"
      />
      <v-select
        v-model="typeFilter"
        :items="catalog.types.map((t) => ({ title: t.name, value: t.id }))"
        label="Item type"
        clearable
        density="compact"
        hide-details
        style="max-width: 200px"
      />
      <v-select
        v-model="userFilter"
        :items="users"
        label="User"
        clearable
        density="compact"
        hide-details
        style="max-width: 200px"
      />
    </div>
    <v-data-table
      :headers="headers"
      :items="filtered"
      :loading="loading"
      item-value="id"
      hover
      @click:row="(_: unknown, { item }: { item: TransferRow }) => show(item.id)"
    >
      <template #[`item.date`]="{ item }">{{ fmtDate(item.date.toDate()) }}</template>
      <template #[`item.lines`]="{ item }">{{ linesSummary(item.lines) }}</template>
      <template #[`item.status`]="{ item }">
        <v-chip v-if="item.status === 'in_transit'" size="small" color="info">In transit</v-chip>
        <v-chip v-else-if="item.reversedBy" size="small" color="grey">Reversed</v-chip>
        <v-chip v-else-if="item.reversalOf" size="small" color="info">Reversal</v-chip>
        <v-chip v-else-if="item.disposal" size="small" color="warning">
          {{ item.disposal.outcome === 'sold' ? 'Sold' : 'Scrapped' }}
        </v-chip>
        <v-chip v-else-if="receiptShort(item)" size="small" color="warning">Short</v-chip>
        <v-chip v-else size="small" color="success">Completed</v-chip>
      </template>
      <template #no-data>No transfers to show.</template>
    </v-data-table>

    <TransferDialog v-model="newDialog" @done="(r) => show(r.id)" />
    <TransferDetailDialog v-model="detailDialog" :transfer="selected" @open="show" />
  </v-container>
</template>
