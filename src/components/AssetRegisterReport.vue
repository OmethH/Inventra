<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAssets } from '@/composables/useAssets'
import { useJobs } from '@/composables/useJobs'
import { useSettings } from '@/stores/settings'
import ExportMenu from '@/components/ExportMenu.vue'
import { ageYears, repairCosts, shouldReplace } from '@/services/reports'
import { fmtDate, fmtLKR, isoDate } from '@/shared/format'
import { ASSET_STATUS_LABELS } from '@/shared/types'

/** Every machine with cost, age, place, status and repair spend: for finance and audits. */
const { rows: assets, loading } = useAssets(ref(undefined))
const { rows: jobs } = useJobs(ref({}))
const settings = useSettings()
const includeDisposed = ref(false)
const flaggedOnly = ref(false)
const pct = computed(() => settings.general.repairReplacePct)
const rows = computed(() => {
  const costs = repairCosts(jobs.value)
  const today = isoDate()
  return assets.value
    .filter((a) => includeDisposed.value || !['scrapped', 'sold'].includes(a.status))
    .map((a) => {
      const repairCost = costs.get(a.id) ?? 0
      return {
        ...a,
        age: ageYears(a.purchaseDate, today),
        repairCost,
        replace: shouldReplace(a, repairCost, pct.value),
      }
    })
    .filter((r) => !flaggedOnly.value || r.replace)
    .sort((a, b) => a.assetTag.localeCompare(b.assetTag))
})
const totals = computed(() => ({
  cost: rows.value.reduce((s, r) => s + (r.purchaseCost ?? 0), 0),
  repair: rows.value.reduce((s, r) => s + r.repairCost, 0),
}))
const headers = [
  { title: 'Tag', key: 'assetTag' },
  { title: 'Name', key: 'name' },
  { title: 'Type', key: 'itemTypeName' },
  { title: 'Location', key: 'locationName' },
  { title: 'Status', key: 'status' },
  { title: 'Purchased', key: 'purchaseDate' },
  { title: 'Age (yrs)', key: 'age', align: 'end' as const },
  { title: 'Cost', key: 'purchaseCost', align: 'end' as const },
  { title: 'Repairs to date', key: 'repairCost', align: 'end' as const },
]
const exportRows = () => [
  [
    'Tag',
    'Name',
    'Type',
    'Brand',
    'Model',
    'Serial no',
    'Location',
    'Status',
    'Purchase date',
    'Age (years)',
    'Purchase cost (LKR)',
    'Repairs to date (LKR)',
    `Repairs over ${pct.value}% of cost`,
    'Supplier',
    'Warranty ends',
  ],
  ...rows.value.map((r) => [
    r.assetTag,
    r.name,
    r.itemTypeName,
    r.brand,
    r.model,
    r.serialNo,
    r.locationName,
    ASSET_STATUS_LABELS[r.status],
    r.purchaseDate,
    r.age,
    r.purchaseCost,
    r.repairCost,
    r.replace ? 'Yes' : '',
    r.supplierName ?? '',
    r.warrantyEndDate,
  ]),
]
</script>

<template>
  <div>
    <div class="d-flex flex-wrap align-center ga-4 mb-2">
      <v-switch
        v-model="includeDisposed"
        label="Include scrapped and sold"
        color="primary"
        hide-details
        density="compact"
      />
      <v-switch
        v-model="flaggedOnly"
        :label="`Only repairs over ${pct}% of cost`"
        color="primary"
        hide-details
        density="compact"
      />
      <v-spacer />
      <ExportMenu name="asset-register" :rows="exportRows" />
    </div>
    <v-data-table
      :headers="headers"
      :items="rows"
      :loading="loading"
      item-value="id"
      density="compact"
      @click:row="
        (_: unknown, r: { item: { id: string } }) => $router.push(`/equipment/${r.item.id}`)
      "
    >
      <template #[`item.purchaseDate`]="{ item }">{{
        item.purchaseDate ? fmtDate(new Date(item.purchaseDate + 'T12:00:00Z')) : '—'
      }}</template>
      <template #[`item.status`]="{ item }">{{ ASSET_STATUS_LABELS[item.status] }}</template>
      <template #[`item.purchaseCost`]="{ item }">{{
        item.purchaseCost == null ? '—' : fmtLKR(item.purchaseCost)
      }}</template>
      <template #[`item.repairCost`]="{ item }">
        <v-chip
          v-if="item.replace"
          color="warning"
          size="small"
          prepend-icon="mdi-alert"
          :title="`Repairs exceed ${pct}% of the purchase cost: consider replacing`"
          >{{ fmtLKR(item.repairCost) }} · replace?</v-chip
        >
        <span v-else>{{ item.repairCost ? fmtLKR(item.repairCost) : '—' }}</span>
      </template>
      <template #[`body.append`]>
        <tr v-if="rows.length">
          <td colspan="7"><strong>Total</strong> ({{ rows.length }} machines)</td>
          <td class="text-end">
            <strong>{{ fmtLKR(totals.cost) }}</strong>
          </td>
          <td class="text-end">
            <strong>{{ fmtLKR(totals.repair) }}</strong>
          </td>
        </tr>
      </template>
      <template #no-data>No equipment.</template>
    </v-data-table>
  </div>
</template>
