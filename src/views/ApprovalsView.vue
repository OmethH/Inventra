<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useBills, useDisposals, type BillRow } from '@/composables/useApprovals'
import DisposalsTable from '@/components/DisposalsTable.vue'
import { fmtDate, fmtLKR } from '@/shared/format'

const route = useRoute()
const router = useRouter()
const tab = ref(route.query.disposal ? 'disposals' : 'bills')
const { rows: bills, loading } = useBills(computed(() => ({ pendingOnly: true })))
const { rows: disposals } = useDisposals(computed(() => ({ pendingOnly: true })))
const headers = [
  { title: 'Bill no', key: 'billNo' },
  { title: 'Supplier', key: 'supplierName' },
  { title: "Supplier's no", key: 'supplierBillNo' },
  { title: 'Date', key: 'billDate' },
  { title: 'Amount', key: 'amount', align: 'end' as const },
  { title: 'Uploaded by', key: 'createdBy.name' },
]
</script>

<template>
  <v-container fluid>
    <h1 class="text-h5 mb-4">Approvals</h1>
    <v-tabs v-model="tab">
      <v-tab value="bills"
        >Bills <v-badge v-if="bills.length" :content="bills.length" color="error" inline
      /></v-tab>
      <v-tab value="disposals"
        >Disposals
        <v-badge v-if="disposals.length" :content="disposals.length" color="error" inline
      /></v-tab>
    </v-tabs>
    <v-window v-model="tab" class="mt-4">
      <v-window-item value="bills">
        <v-data-table
          :headers="headers"
          :items="bills"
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
          <template #no-data>No bills waiting for approval.</template>
        </v-data-table>
      </v-window-item>
      <v-window-item value="disposals"><DisposalsTable pending-only /></v-window-item>
    </v-window>
  </v-container>
</template>
