<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useStockChecks } from '@/composables/useStockChecks'
import ExportMenu from '@/components/ExportMenu.vue'
import { differences, type StockCheckRow } from '@/services/stockChecks'
import { fmtDateTime } from '@/shared/format'
import { STOCK_CHECK_STATUS_LABELS, type StockCheckStatus } from '@/shared/types'

/** Stock check history, all the user may see or one location's. */
const props = defineProps<{ locationId?: string }>()
const router = useRouter()
const { rows, loading } = useStockChecks(computed(() => ({ locationId: props.locationId })))
const color: Record<StockCheckStatus, string> = {
  counting: 'blue',
  submitted: 'orange',
  confirmed: 'success',
  cancelled: 'grey',
}
const headers = computed(() => [
  { title: 'No', key: 'checkNo' },
  ...(props.locationId ? [] : [{ title: 'Location', key: 'locationName' }]),
  { title: 'Started', key: 'createdAt' },
  { title: 'Status', key: 'status' },
  { title: 'Differences', key: 'diff', align: 'end' as const },
])
const items = computed(() => rows.value.map((r) => ({ ...r, diff: differences(r).changed })))
const exportRows = () => [
  ['Check', 'Location', 'Started', 'Status', 'Line', 'Expected', 'Counted', 'Difference', 'Note'],
  ...rows.value.flatMap((c) => {
    const d = differences(c)
    const head = [
      c.checkNo,
      c.locationName,
      fmtDateTime(c.createdAt.toDate()),
      STOCK_CHECK_STATUS_LABELS[c.status],
    ]
    return [
      ...d.categories.map((l) => [...head, l.label, l.expected, l.counted, l.delta, l.note]),
      ...d.assets.map((a) => [
        ...head,
        `${a.tag} ${a.name}`,
        'present',
        a.result ?? '',
        a.change ?? '',
        a.note,
      ]),
    ]
  }),
]
</script>

<template>
  <div>
    <div class="d-flex mb-2">
      <v-spacer />
      <ExportMenu
        :name="locationId ? 'stock-checks-location' : 'stock-checks'"
        :rows="exportRows"
      />
    </div>
    <v-data-table
      :headers="headers"
      :items="items"
      :loading="loading"
      :sort-by="[{ key: 'checkNo', order: 'desc' }]"
      item-value="id"
      hover
      class="cursor-pointer"
      @click:row="
        (_: unknown, r: { item: StockCheckRow }) => router.push(`/stock-checks/${r.item.id}`)
      "
    >
      <template #[`item.createdAt`]="{ item }">{{ fmtDateTime(item.createdAt.toDate()) }}</template>
      <template #[`item.status`]="{ item }">
        <v-chip size="small" :color="color[item.status]">{{
          STOCK_CHECK_STATUS_LABELS[item.status]
        }}</v-chip>
      </template>
      <template #no-data>No stock checks yet.</template>
    </v-data-table>
  </div>
</template>
