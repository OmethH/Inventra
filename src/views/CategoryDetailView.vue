<script setup lang="ts">
import ExportMenu from '@/components/ExportMenu.vue'
import { computed, onScopeDispose, ref, watch } from 'vue'
import { collection, onSnapshot, query, where, type Unsubscribe } from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'
import { useCatalog } from '@/stores/catalog'
import { useStock } from '@/composables/useAssets'
import AddStockDialog from '@/components/AddStockDialog.vue'
import { historySheet, historyText } from '@/shared/format'
import type { HistoryEntry } from '@/shared/types'

const props = defineProps<{ id: string }>()
const auth = useAuth()
const catalog = useCatalog()
const { rows: stock } = useStock(ref(undefined))
const dialog = ref(false)

const category = computed(() => catalog.categories.find((c) => c.id === props.id))
const type = computed(() => (category.value ? catalog.type(category.value.itemTypeId) : undefined))
const here = computed(() =>
  stock.value
    .filter((s) => s.categoryId === props.id && s.quantity > 0)
    .sort((a, b) => a.locationName.localeCompare(b.locationName)),
)
const total = computed(() => here.value.reduce((n, s) => n + s.quantity, 0))

// History: admins/approvers see all entries; managers only entries touching their locations
// (rules require the array-contains-any filter). Sorted here to avoid a composite index.
const history = ref<(HistoryEntry & { id: string })[]>([])
let unsub: Unsubscribe | null = null
watch(
  () =>
    [props.id, auth.user?.uid, auth.hasRole('admin', 'approver'), auth.locationIds.join()] as const,
  ([id, uid, seesAll]) => {
    unsub?.()
    history.value = []
    if (!uid) return
    const col = collection(db, 'categories', id, 'history')
    const own = auth.locationIds.slice(0, 30)
    if (!seesAll && !own.length) return
    unsub = onSnapshot(
      seesAll ? col : query(col, where('locationIds', 'array-contains-any', own)),
      (s) =>
        (history.value = s.docs
          .map((d) => ({ id: d.id, ...(d.data() as HistoryEntry) }))
          .filter((h) => h.at)
          .sort((a, b) => b.at.toDate().getTime() - a.at.toDate().getTime())),
      () => (history.value = []),
    )
  },
  { immediate: true },
)
onScopeDispose(() => unsub?.())
</script>

<template>
  <v-container fluid>
    <v-btn variant="text" prepend-icon="mdi-arrow-left" to="/stock" class="mb-2">Stock</v-btn>
    <v-alert v-if="!category" type="info" variant="tonal">Category not found.</v-alert>
    <template v-else>
      <div class="d-flex align-start flex-wrap ga-2 mb-4">
        <div class="mr-auto">
          <h1 class="text-h5">{{ type?.name }} {{ category.name }}</h1>
          <div class="text-medium-emphasis">
            {{ total }} in total across the locations you can see
          </div>
        </div>
        <v-btn v-if="auth.hasRole('admin')" prepend-icon="mdi-plus" @click="dialog = true"
          >Add stock</v-btn
        >
      </div>
      <v-row>
        <v-col cols="12" md="4">
          <v-card title="By location" variant="outlined">
            <v-table density="compact">
              <tbody>
                <tr v-for="s in here" :key="s.id">
                  <td>{{ s.locationName }}</td>
                  <td class="text-end">{{ s.quantity }}</td>
                </tr>
                <tr v-if="!here.length">
                  <td class="text-medium-emphasis">None in stock.</td>
                </tr>
              </tbody>
            </v-table>
          </v-card>
        </v-col>
        <v-col cols="12" md="8">
          <v-card title="History" variant="outlined">
            <template #append>
              <ExportMenu name="history" :rows="() => historySheet(history)" />
            </template>
            <v-card-text>
              <v-timeline v-if="history.length" side="end" density="compact" align="start">
                <v-timeline-item
                  v-for="h in history"
                  :key="h.id"
                  size="x-small"
                  :dot-color="h.type === 'transfer' ? 'primary' : 'grey'"
                >
                  {{ historyText(h) }}
                </v-timeline-item>
              </v-timeline>
              <div v-else class="text-medium-emphasis">No history yet.</div>
            </v-card-text>
          </v-card>
        </v-col>
      </v-row>
    </template>
    <AddStockDialog v-model="dialog" :category-id="id" />
  </v-container>
</template>
