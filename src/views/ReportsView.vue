<script setup lang="ts">
import { useSaved } from '@/composables/useSaved'
import { computed, ref } from 'vue'
import { useBills } from '@/composables/useApprovals'
import BillsTable from '@/components/BillsTable.vue'
import DisposalsTable from '@/components/DisposalsTable.vue'
import ExportMenu from '@/components/ExportMenu.vue'
import WarrantyReport from '@/components/WarrantyReport.vue'
import AssetRegisterReport from '@/components/AssetRegisterReport.vue'
import { fmtLKR } from '@/shared/format'

const tab = useSaved('tab', 'spend')
const { rows: bills, loading } = useBills(ref({}))
const dateFrom = useSaved('dateFrom', '')
const dateTo = useSaved('dateTo', '')
/** Approved bills in the date range, summed per supplier, biggest first. */
const spend = computed(() => {
  const m = new Map<
    string,
    { supplierId: string; supplier: string; bills: number; amount: number }
  >()
  for (const b of bills.value) {
    if (b.status !== 'approved') continue
    if (
      (dateFrom.value && b.billDate < dateFrom.value) ||
      (dateTo.value && b.billDate > dateTo.value)
    )
      continue
    const r = m.get(b.supplierId) ?? {
      supplierId: b.supplierId,
      supplier: b.supplierName,
      bills: 0,
      amount: 0,
    }
    r.bills++
    r.amount += b.amount
    m.set(b.supplierId, r)
  }
  return [...m.values()].sort((a, b) => b.amount - a.amount)
})
const total = computed(() => spend.value.reduce((s, r) => s + r.amount, 0))
const headers = [
  { title: 'Supplier', key: 'supplier' },
  { title: 'Approved bills', key: 'bills', align: 'end' as const },
  { title: 'Spend', key: 'amount', align: 'end' as const },
]
const exportRows = () => [
  ['Supplier', 'Approved bills', 'Spend (LKR)', 'From', 'To'],
  ...spend.value.map((r) => [r.supplier, r.bills, r.amount, dateFrom.value, dateTo.value]),
  ['Total', spend.value.reduce((s, r) => s + r.bills, 0), total.value, '', ''],
]
</script>

<template>
  <v-container fluid>
    <h1 class="text-h5 mb-4">Reports</h1>
    <v-tabs v-model="tab" show-arrows>
      <v-tab value="spend">Spend per supplier</v-tab>
      <v-tab value="bills">Bills</v-tab>
      <v-tab value="disposals">Disposals</v-tab>
      <v-tab value="warranty">Warranty ending</v-tab>
      <v-tab value="register">Asset register</v-tab>
    </v-tabs>
    <v-window v-model="tab" class="mt-4">
      <v-window-item value="spend">
        <div class="d-flex flex-wrap align-center ga-2 mb-2">
          <v-text-field
            v-model="dateFrom"
            type="date"
            label="Bill date from"
            density="compact"
            hide-details
            style="max-width: 180px"
          />
          <v-text-field
            v-model="dateTo"
            type="date"
            label="to"
            density="compact"
            hide-details
            style="max-width: 180px"
          />
          <ExportMenu name="spend-per-supplier" :rows="exportRows" />
        </div>
        <v-data-table
          :headers="headers"
          :items="spend"
          :loading="loading"
          item-value="supplierId"
          :items-per-page="-1"
          hide-default-footer
        >
          <template #[`item.supplier`]="{ item }"
            ><router-link :to="`/suppliers/${item.supplierId}`">{{
              item.supplier
            }}</router-link></template
          >
          <template #[`item.amount`]="{ item }">{{ fmtLKR(item.amount) }}</template>
          <template #no-data>No approved bills in this period.</template>
          <template #[`body.append`]>
            <tr v-if="spend.length">
              <td><strong>Total</strong></td>
              <td />
              <td class="text-end">
                <strong>{{ fmtLKR(total) }}</strong>
              </td>
            </tr>
          </template>
        </v-data-table>
      </v-window-item>
      <v-window-item value="bills"><BillsTable /></v-window-item>
      <v-window-item value="disposals"><DisposalsTable /></v-window-item>
      <v-window-item value="warranty"><WarrantyReport /></v-window-item>
      <v-window-item value="register"><AssetRegisterReport /></v-window-item>
    </v-window>
  </v-container>
</template>
