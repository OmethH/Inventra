<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '@/stores/auth'
import { useLocations } from '@/stores/locations'
import StockChecksTable from '@/components/StockChecksTable.vue'
import { startCheck } from '@/services/stockChecks'
import { SCRAP_ID } from '@/shared/types'

const auth = useAuth()
const router = useRouter()
const locations = useLocations()
const dialog = ref(false)
const pick = ref<string | null>(null)
const busy = ref(false)
const error = ref('')
const items = computed(() => [
  { value: '__all__', title: 'All locations (one check each)' },
  ...locations.list
    .filter((l) => l.active && l.id !== SCRAP_ID)
    .map((l) => ({ value: l.id, title: l.name })),
])

async function start() {
  if (!pick.value) return (error.value = 'Choose a location.')
  error.value = ''
  busy.value = true
  try {
    const targets =
      pick.value === '__all__'
        ? locations.list.filter((l) => l.active && l.id !== SCRAP_ID)
        : locations.list.filter((l) => l.id === pick.value)
    let last = ''
    for (const l of targets) last = await startCheck({ id: l.id, name: l.name }, auth.actor())
    dialog.value = false
    if (targets.length === 1) router.push(`/stock-checks/${last}`)
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <v-container fluid>
    <div class="d-flex align-center mb-4">
      <h1 class="text-h5 mr-auto">Stock checks</h1>
      <v-btn
        v-if="auth.hasRole('admin')"
        color="primary"
        prepend-icon="mdi-clipboard-check"
        @click="((dialog = true), (pick = null))"
        >Start stock check</v-btn
      >
    </div>
    <StockChecksTable />
    <v-dialog v-model="dialog" max-width="480">
      <v-card title="Start a stock check">
        <v-card-text>
          <p class="mb-4 text-medium-emphasis">
            Records what the system says is there now. The location's manager then counts and
            submits; you review and confirm the differences.
          </p>
          <v-select v-model="pick" :items="items" label="Location" />
          <v-alert v-if="error" type="error" density="compact">{{ error }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="dialog = false">Cancel</v-btn>
          <v-btn color="primary" variant="flat" :loading="busy" @click="start">Start</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-container>
</template>
