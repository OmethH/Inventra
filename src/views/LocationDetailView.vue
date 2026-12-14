<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'
import { doc, getDoc } from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'
import { useLocations } from '@/stores/locations'
import LocationDialog from '@/components/LocationDialog.vue'
import { LOCATION_TYPE_LABELS } from '@/shared/types'

const props = defineProps<{ id: string }>()
const auth = useAuth()
const locations = useLocations()
const location = computed(() => locations.byId[props.id])
const tab = ref('equipment')
const dialog = ref(false)
const canEdit = computed(() => auth.hasRole('super_admin') && !location.value?.system)

// Manager names: only admins may read other users' profiles.
const managers = ref<string[]>([])
watchEffect(async () => {
  const ids = location.value?.managerIds ?? []
  if (!auth.hasRole('admin') || !ids.length) return (managers.value = [])
  const snaps = await Promise.all(ids.map((id) => getDoc(doc(db, 'users', id))))
  managers.value = snaps.map((s) => s.data()?.name ?? 'Unknown')
})
</script>

<template>
  <v-container fluid>
    <v-btn variant="text" prepend-icon="mdi-arrow-left" to="/locations" class="mb-2"
      >Locations</v-btn
    >

    <v-alert v-if="!location" type="info" variant="tonal">
      Location not found, or you do not have access to it.
    </v-alert>

    <template v-else>
      <div class="d-flex align-start flex-wrap ga-2 mb-4">
        <div class="mr-auto">
          <h1 class="text-h5">
            {{ location.name }}
            <v-chip size="small" class="ml-1">{{ location.code }}</v-chip>
            <v-chip v-if="!location.active" size="small" color="grey" class="ml-1">Inactive</v-chip>
          </h1>
          <div class="text-medium-emphasis">
            {{ LOCATION_TYPE_LABELS[location.type] }}
            <template v-if="location.address"> · {{ location.address }}</template>
          </div>
          <div v-if="managers.length" class="text-medium-emphasis">
            Managers: {{ managers.join(', ') }}
          </div>
          <div v-if="location.system" class="text-medium-emphasis">
            <v-icon size="small" icon="mdi-lock" /> System location: cannot be renamed, deactivated
            or deleted.
          </div>
        </div>
        <v-btn v-if="canEdit" prepend-icon="mdi-pencil" @click="dialog = true">Edit</v-btn>
      </div>

      <v-tabs v-model="tab" show-arrows>
        <v-tab value="equipment">Equipment</v-tab>
        <v-tab value="stock">Stock items</v-tab>
        <v-tab value="in">Transfers in</v-tab>
        <v-tab value="out">Transfers out</v-tab>
      </v-tabs>
      <v-window v-model="tab" class="pt-4">
        <!-- Filled in by Phase 1 steps 5 (equipment), 6 (stock) and 7 (transfers). -->
        <v-window-item value="equipment"><v-empty-state title="No equipment yet" /></v-window-item>
        <v-window-item value="stock"><v-empty-state title="No stock items yet" /></v-window-item>
        <v-window-item value="in"><v-empty-state title="No transfers in yet" /></v-window-item>
        <v-window-item value="out"><v-empty-state title="No transfers out yet" /></v-window-item>
      </v-window>
    </template>

    <LocationDialog v-model="dialog" :location="location ?? null" />
  </v-container>
</template>
