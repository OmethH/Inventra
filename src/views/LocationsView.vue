<script setup lang="ts">
import { useSaved } from '@/composables/useSaved'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '@/stores/auth'
import { useLocations, type LocationRow } from '@/stores/locations'
import LocationDialog from '@/components/LocationDialog.vue'
import { LOCATION_TYPE_LABELS } from '@/shared/types'

const auth = useAuth()
const locations = useLocations()
const router = useRouter()
const search = useSaved('search', '')
const showInactive = useSaved('showInactive', false)
const dialog = ref(false)

const rows = computed(() => locations.list.filter((l) => showInactive.value || l.active))
const headers = [
  { title: 'Name', key: 'name' },
  { title: 'Code', key: 'code' },
  { title: 'Type', key: 'type' },
  { title: 'Address', key: 'address', sortable: false },
  { title: 'Status', key: 'active' },
]
const open = (l: LocationRow) => router.push(`/locations/${l.id}`)
</script>

<template>
  <v-container fluid>
    <div class="page-head">
      <h1 class="text-h5">Locations</h1>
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
        prepend-icon="mdi-map-marker-plus"
        @click="dialog = true"
      >
        Add location
      </v-btn>
    </div>

    <v-data-table
      :headers="headers"
      :items="rows"
      :search="search"
      item-value="id"
      hover
      @click:row="(_: unknown, { item }: { item: LocationRow }) => open(item)"
    >
      <template #[`item.name`]="{ item }">
        {{ item.name }}
        <v-icon v-if="item.system" size="small" icon="mdi-lock" title="System location" />
      </template>
      <template #[`item.type`]="{ item }">{{ LOCATION_TYPE_LABELS[item.type] }}</template>
      <template #[`item.active`]="{ item }">
        <v-chip :color="item.active ? 'success' : 'grey'" size="small">
          {{ item.active ? 'Active' : 'Inactive' }}
        </v-chip>
      </template>
    </v-data-table>

    <LocationDialog v-model="dialog" :location="null" />
  </v-container>
</template>
