<script setup lang="ts">
import SelectAll from '@/components/SelectAll.vue'
import { useSaved } from '@/composables/useSaved'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '@/stores/auth'
import { useSuppliers, type SupplierRow } from '@/stores/suppliers'
import SupplierDialog from '@/components/SupplierDialog.vue'
import ExportMenu from '@/components/ExportMenu.vue'
import { SUPPLY_LABELS, type SupplyKind } from '@/shared/types'

const auth = useAuth()
const router = useRouter()
const suppliers = useSuppliers()
const search = useSaved('search', '')
const supplies = useSaved<SupplyKind[]>('supplies', [])
const showInactive = useSaved('showInactive', false)
const dialog = ref(false)
const filtered = computed(() =>
  suppliers.list.filter(
    (s) =>
      (showInactive.value || s.active) &&
      (!supplies.value.length || supplies.value.some((k) => s.supplies.includes(k))) &&
      (!search.value ||
        `${s.name} ${s.contactPerson} ${s.phone} ${s.email}`
          .toLowerCase()
          .includes(search.value.toLowerCase())),
  ),
)
const supplyItems = Object.entries(SUPPLY_LABELS).map(([value, title]) => ({ value, title }))
const headers = [
  { title: 'Name', key: 'name' },
  { title: 'Contact', key: 'contactPerson' },
  { title: 'Phone', key: 'phone' },
  { title: 'Email', key: 'email' },
  { title: 'Supplies', key: 'supplies', sortable: false },
]
const exportRows = () => [
  ['Name', 'Contact person', 'Phone', 'Email', 'Address', 'Supplies', 'Notes', 'Active'],
  ...filtered.value.map((s) => [
    s.name,
    s.contactPerson,
    s.phone,
    s.email,
    s.address,
    s.supplies.map((k) => SUPPLY_LABELS[k]).join(', '),
    s.notes,
    s.active ? 'Yes' : 'No',
  ]),
]
</script>

<template>
  <v-container fluid>
    <div class="page-head">
      <h1 class="text-h5">Suppliers</h1>
      <v-btn
        v-if="auth.hasRole('admin')"
        color="primary"
        prepend-icon="mdi-plus"
        @click="dialog = true"
        >Add supplier</v-btn
      >
    </div>
    <div class="d-flex flex-wrap align-center ga-2 mb-2">
      <v-text-field
        v-model="search"
        prepend-inner-icon="mdi-magnify"
        placeholder="Search name, contact, phone"
        density="compact"
        hide-details
        style="min-width: 200px; max-width: 320px"
      />
      <v-select
        v-model="supplies"
        :items="supplyItems"
        label="Supplies"
        multiple
        clearable
        density="compact"
        hide-details
        style="min-width: 160px; max-width: 280px"
      >
        <template #prepend-item><SelectAll v-model="supplies" :items="supplyItems" /></template>
      </v-select>
      <v-switch v-model="showInactive" label="Show inactive" density="compact" hide-details />
      <ExportMenu name="suppliers" :rows="exportRows" />
    </div>
    <v-data-table
      :headers="headers"
      :items="filtered"
      item-value="id"
      hover
      class="cursor-pointer"
      @click:row="
        (_: unknown, { item }: { item: SupplierRow }) => router.push(`/suppliers/${item.id}`)
      "
    >
      <template #[`item.name`]="{ item }">
        {{ item.name }} <v-chip v-if="!item.active" size="x-small">Inactive</v-chip>
      </template>
      <template #[`item.supplies`]="{ item }">
        <v-chip v-for="k in item.supplies" :key="k" size="x-small" class="mr-1">{{
          SUPPLY_LABELS[k]
        }}</v-chip>
      </template>
      <template #no-data>No suppliers yet.</template>
    </v-data-table>
    <SupplierDialog v-model="dialog" :supplier="null" />
  </v-container>
</template>
