<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAssets } from '@/composables/useAssets'
import ExportMenu from '@/components/ExportMenu.vue'
import { addDays, fmtDate, isoDate } from '@/shared/format'

/** Equipment whose warranty ends within the next N days (Phase 4 E). */
const { rows, loading } = useAssets(ref(undefined))
const days = ref(30)
const rowsDue = computed(() => {
  const today = isoDate()
  const until = addDays(today, days.value)
  return rows.value
    .filter(
      (a) =>
        a.warrantyEndDate &&
        a.warrantyEndDate >= today &&
        a.warrantyEndDate <= until &&
        !['scrapped', 'sold'].includes(a.status),
    )
    .sort((a, b) => a.warrantyEndDate!.localeCompare(b.warrantyEndDate!))
})
const show = (iso: string) => fmtDate(new Date(iso + 'T12:00:00Z'))
const headers = [
  { title: 'Tag', key: 'assetTag' },
  { title: 'Name', key: 'name' },
  { title: 'Location', key: 'locationName' },
  { title: 'Supplier', key: 'supplierName' },
  { title: 'Warranty ends', key: 'warrantyEndDate' },
]
const exportRows = () => [
  ['Tag', 'Name', 'Type', 'Location', 'Supplier', 'Warranty ends'],
  ...rowsDue.value.map((a) => [
    a.assetTag,
    a.name,
    a.itemTypeName,
    a.locationName,
    a.supplierName ?? '',
    a.warrantyEndDate,
  ]),
]
</script>

<template>
  <div>
    <div class="d-flex flex-wrap align-center ga-2 mb-2">
      <v-btn-toggle v-model="days" mandatory density="compact" variant="outlined" color="primary">
        <v-btn :value="30">30 days</v-btn>
        <v-btn :value="60">60 days</v-btn>
        <v-btn :value="90">90 days</v-btn>
      </v-btn-toggle>
      <v-spacer />
      <ExportMenu :name="`warranty-ending-${days}-days`" :rows="exportRows" />
    </div>
    <v-data-table
      :headers="headers"
      :items="rowsDue"
      :loading="loading"
      item-value="id"
      @click:row="
        (_: unknown, r: { item: { id: string } }) => $router.push(`/equipment/${r.item.id}`)
      "
    >
      <template #[`item.supplierName`]="{ item }">
        <router-link v-if="item.supplierId" :to="`/suppliers/${item.supplierId}`" @click.stop>{{
          item.supplierName
        }}</router-link>
      </template>
      <template #[`item.warrantyEndDate`]="{ item }">{{ show(item.warrantyEndDate!) }}</template>
      <template #no-data>No warranty ends in the next {{ days }} days.</template>
    </v-data-table>
  </div>
</template>
