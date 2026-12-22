<script setup lang="ts">
import SelectAll from '@/components/SelectAll.vue'
import { useSaved } from '@/composables/useSaved'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useBills, type BillRow } from '@/composables/useApprovals'
import ExportMenu from '@/components/ExportMenu.vue'
import { fmtDate, fmtDateTime, fmtLKR } from '@/shared/format'
import { BILL_STATUS_LABELS, type BillStatus } from '@/shared/types'

const props = defineProps<{ supplierId?: string }>()
const router = useRouter()
const { rows, loading } = useBills(computed(() => ({ supplierId: props.supplierId })))
const statusFilter = useSaved<BillStatus[]>('statusFilter', [])
const supplierFilter = useSaved<string[]>('supplierFilter', [])
const dateFrom = useSaved('dateFrom', '')
const dateTo = useSaved('dateTo', '')
const search = useSaved('search', '')
const filtered = computed(() =>
  rows.value.filter(
    (b) =>
      (!statusFilter.value.length || statusFilter.value.includes(b.status)) &&
      (!supplierFilter.value.length || supplierFilter.value.includes(b.supplierId)) &&
      (!dateFrom.value || b.billDate >= dateFrom.value) &&
      (!dateTo.value || b.billDate <= dateTo.value) &&
      (!search.value ||
        `${b.billNo} ${b.supplierBillNo} ${b.supplierName} ${b.narration}`
          .toLowerCase()
          .includes(search.value.toLowerCase())),
  ),
)
defineExpose({ filtered })
const total = computed(() =>
  filtered.value.reduce((s, b) => s + (b.status === 'withdrawn' ? 0 : b.amount), 0),
)
const statusItems = Object.entries(BILL_STATUS_LABELS).map(([value, title]) => ({ value, title }))
const supplierItems = computed(() =>
  [...new Map(rows.value.map((b) => [b.supplierId, b.supplierName]))].map(([value, title]) => ({
    value,
    title,
  })),
)
const headers = computed(() => [
  { title: 'Bill no', key: 'billNo' },
  ...(props.supplierId ? [] : [{ title: 'Supplier', key: 'supplierName' }]),
  { title: "Supplier's no", key: 'supplierBillNo' },
  { title: 'Date', key: 'billDate' },
  { title: 'Amount', key: 'amount', align: 'end' as const },
  { title: 'Status', key: 'status' },
  { title: 'Uploaded by', key: 'createdBy.name' },
])
const color = (s: BillStatus) =>
  ({ pending_approval: 'orange', approved: 'success', rejected: 'error', withdrawn: 'grey' })[s]
const exportRows = () => [
  [
    'Bill no',
    'Supplier',
    "Supplier's bill no",
    'Bill date',
    'Amount (LKR)',
    'Status',
    'Narration',
    'Uploaded by',
    'Uploaded',
    'Decided by',
    'Designation',
    'Decided',
    'Note / reason',
  ],
  ...filtered.value.map((b) => {
    const d = b.approval ?? b.rejection
    return [
      b.billNo,
      b.supplierName,
      b.supplierBillNo,
      b.billDate,
      b.amount,
      BILL_STATUS_LABELS[b.status],
      b.narration,
      b.createdBy.name,
      fmtDateTime(b.createdAt.toDate()),
      d?.by.name ?? '',
      d?.by.designation ?? '',
      d ? fmtDateTime(d.at.toDate()) : '',
      b.approval?.note ?? b.rejection?.reason ?? '',
    ]
  }),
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
        style="min-width: 180px; max-width: 260px"
      />
      <v-select
        v-model="statusFilter"
        :items="statusItems"
        label="Status"
        multiple
        clearable
        density="compact"
        hide-details
        style="min-width: 150px; max-width: 240px"
      >
        <template #prepend-item><SelectAll v-model="statusFilter" :items="statusItems" /></template>
      </v-select>
      <v-select
        v-if="!supplierId"
        v-model="supplierFilter"
        :items="supplierItems"
        label="Supplier"
        multiple
        clearable
        density="compact"
        hide-details
        style="min-width: 150px; max-width: 260px"
      >
        <template #prepend-item
          ><SelectAll v-model="supplierFilter" :items="supplierItems"
        /></template>
      </v-select>
      <v-text-field
        v-model="dateFrom"
        type="date"
        label="From"
        density="compact"
        hide-details
        style="max-width: 160px"
      />
      <v-text-field
        v-model="dateTo"
        type="date"
        label="To"
        density="compact"
        hide-details
        style="max-width: 160px"
      />
      <ExportMenu name="bills" :rows="exportRows" />
      <slot name="actions" />
    </div>
    <v-data-table
      :headers="headers"
      :items="filtered"
      :loading="loading"
      item-value="id"
      hover
      class="cursor-pointer"
      @click:row="(_: unknown, { item }: { item: BillRow }) => router.push(`/bills/${item.id}`)"
    >
      <template #[`item.billDate`]="{ item }">{{
        fmtDate(new Date(item.billDate + 'T00:00:00+05:30'))
      }}</template>
      <template #[`item.amount`]="{ item }">{{ fmtLKR(item.amount) }}</template>
      <template #[`item.status`]="{ item }">
        <v-chip size="small" :color="color(item.status)">{{
          BILL_STATUS_LABELS[item.status]
        }}</v-chip>
      </template>
      <template #no-data>No bills.</template>
      <template #[`body.append`]>
        <tr v-if="filtered.length">
          <td :colspan="headers.length" class="text-end text-medium-emphasis">
            Total (excluding withdrawn): <strong>{{ fmtLKR(total) }}</strong>
          </td>
        </tr>
      </template>
    </v-data-table>
  </div>
</template>
