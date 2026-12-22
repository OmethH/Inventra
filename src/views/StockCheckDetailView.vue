<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue'
import { doc, onSnapshot, type DocumentSnapshot, type Unsubscribe } from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'
import { useCatalog } from '@/stores/catalog'
import { useSettings } from '@/stores/settings'
import ExportMenu from '@/components/ExportMenu.vue'
import {
  confirmCheck,
  differences,
  reopenCheck,
  saveCounts,
  submitCheck,
  validateCounts,
  type StockCheckRow,
} from '@/services/stockChecks'
import { fmtDateTime } from '@/shared/format'
import { STOCK_CHECK_STATUS_LABELS, type AssetCheck, type StockCheck } from '@/shared/types'

const props = defineProps<{ id: string }>()
const auth = useAuth()
const catalog = useCatalog()
const settings = useSettings()
const check = ref<StockCheckRow | null>(null)
const missing = ref(false)

// What the counter is editing; loaded from the check when it opens or changes status.
const counted = ref<Record<string, number | string>>({})
const results = ref<Record<string, AssetCheck>>({})
const notes = ref<Record<string, string>>({})
const categories = ref<StockCheck['categories']>({})
let loadedKey = ''

let unsub: Unsubscribe | null = null
watch(
  () => props.id,
  (id) => {
    unsub?.()
    loadedKey = ''
    unsub = onSnapshot(doc(db, 'stockChecks', id), onCheck, () => (missing.value = true))
  },
  { immediate: true },
)
function onCheck(s: DocumentSnapshot) {
  check.value = s.exists() ? ({ id: s.id, ...s.data() } as StockCheckRow) : null
  missing.value = !s.exists()
  const c = check.value
  if (c && `${c.id}:${c.status}` !== loadedKey) {
    loadedKey = `${c.id}:${c.status}`
    counted.value = { ...c.counted }
    results.value = { ...c.assetResults }
    notes.value = { ...c.notes }
    categories.value = { ...c.categories }
  }
}
onScopeDispose(() => unsub?.())

const canCount = computed(
  () =>
    check.value?.status === 'counting' &&
    (auth.hasRole('admin') ||
      (auth.roles.includes('location_manager') &&
        auth.locationIds.includes(check.value.locationId))),
)
const canConfirm = computed(
  () =>
    check.value?.status === 'submitted' &&
    (auth.hasRole('admin') ||
      (auth.roles.includes('approver') && settings.general.approversConfirmStockChecks)),
)

/** The check as it would be saved now (numbers parsed). */
const draft = computed(() => {
  const c = check.value!
  const nums: Record<string, number> = {}
  for (const [k, v] of Object.entries(counted.value)) if (v !== '' && v != null) nums[k] = Number(v)
  return {
    ...c,
    counted: nums,
    assetResults: results.value,
    notes: Object.fromEntries(Object.entries(notes.value).filter(([, v]) => v.trim())),
    categories: categories.value,
  }
})
const diff = computed(() => (check.value ? differences(draft.value) : null))

// ---- adding a line for something found that was not expected
const addType = ref<string | null>(null)
const addCat = ref<string | null>(null)
const typeItems = computed(() =>
  catalog.types
    .filter((t) => t.trackingMode === 'quantity' && t.active)
    .map((t) => ({ value: t.id, title: t.name })),
)
const catItems = computed(() =>
  catalog
    .categoriesOf(addType.value ?? '')
    .filter((c) => !(c.id in categories.value))
    .map((c) => ({ value: c.id, title: c.name })),
)
function addLine() {
  const t = catalog.types.find((x) => x.id === addType.value)
  const c = catalog.categoriesOf(addType.value ?? '').find((x) => x.id === addCat.value)
  if (!t || !c) return
  categories.value = {
    ...categories.value,
    [c.id]: {
      label: `${t.name} ${c.name}`,
      itemTypeId: t.id,
      itemTypeName: t.name,
      categoryName: c.name,
    },
  }
  counted.value = { ...counted.value, [c.id]: '' }
  addCat.value = null
}

const busy = ref(false)
const error = ref('')
const message = ref('')
const reviewNote = ref('')
async function run(f: () => Promise<unknown>, done = '') {
  error.value = ''
  message.value = ''
  busy.value = true
  try {
    await f()
    message.value = done
  } catch (e) {
    error.value =
      (e as { code?: string }).code === 'permission-denied'
        ? 'You cannot do this on this check.'
        : (e as Error).message
  } finally {
    busy.value = false
  }
}
const save = () => run(() => saveCounts(props.id, draft.value, auth.actor()), 'Saved.')
function submit() {
  const err = validateCounts(draft.value)
  if (err) return (error.value = err)
  run(() => submitCheck(draft.value, auth.actor()))
}
const confirm_ = () => run(() => confirmCheck(props.id, reviewNote.value, auth.actor()))
const sendBack = () => run(() => reopenCheck(props.id, 'counting', auth.actor()))
function cancel() {
  if (!confirm(`Cancel ${check.value!.checkNo}? Nothing will be adjusted.`)) return
  run(() => reopenCheck(props.id, 'cancelled', auth.actor()))
}

const exportRows = () => [
  ['Line', 'Expected', 'Counted', 'Difference', 'Note'],
  ...diff.value!.categories.map((l) => [l.label, l.expected, l.counted, l.delta, l.note]),
  ...diff.value!.assets.map((a) => [
    `${a.tag} ${a.name}`,
    'present',
    a.result,
    a.change ?? '',
    a.note,
  ]),
]
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')
const RESULT_LABEL: Record<string, string> = {
  missing: 'Will be marked missing',
  found: 'Found again: back in use',
  damaged: 'Damage noted in history',
}
</script>

<template>
  <v-container style="max-width: 900px">
    <v-btn variant="text" prepend-icon="mdi-arrow-left" to="/stock-checks" class="mb-2"
      >Stock checks</v-btn
    >
    <v-alert v-if="missing" type="info" variant="tonal"
      >Stock check not found, or you cannot see it.</v-alert
    >
    <template v-else-if="check && diff">
      <div class="d-flex flex-wrap align-center ga-2 mb-1">
        <h1 class="text-h5">{{ check.checkNo }} · {{ check.locationName }}</h1>
        <v-chip color="primary">{{ STOCK_CHECK_STATUS_LABELS[check.status] }}</v-chip>
        <v-spacer />
        <ExportMenu :name="check.checkNo" :rows="exportRows" />
      </div>
      <p class="text-body-2 text-medium-emphasis mb-4">
        Started {{ check.createdAt ? fmtDateTime(check.createdAt.toDate()) : '' }} by
        {{ check.createdBy.name }}
        <template v-if="check.submittedBy && check.submittedAt">
          · counted by {{ check.submittedBy.name }}, {{ fmtDateTime(check.submittedAt.toDate()) }}
        </template>
        <template v-if="check.confirmedBy && check.confirmedAt">
          · confirmed by {{ check.confirmedBy.name }},
          {{ fmtDateTime(check.confirmedAt.toDate()) }}
        </template>
      </p>

      <!-- Counting -->
      <template v-if="canCount">
        <v-alert type="info" variant="tonal" density="compact" class="mb-4">
          Count what is physically there. Expected quantities are hidden until you submit, so the
          count is not influenced by them.
        </v-alert>
        <v-card variant="outlined" title="Stock items" class="mb-4">
          <v-list>
            <v-list-item v-for="l in diff.categories" :key="l.categoryId">
              <div class="d-flex flex-wrap align-center ga-2">
                <div class="mr-auto">{{ l.label }}</div>
                <v-text-field
                  v-model="counted[l.categoryId]"
                  type="number"
                  min="0"
                  inputmode="numeric"
                  label="Counted"
                  density="compact"
                  hide-details
                  style="max-width: 120px"
                />
              </div>
              <v-text-field
                v-model="notes[l.categoryId]"
                placeholder="Note (optional)"
                density="compact"
                variant="plain"
                hide-details
              />
            </v-list-item>
            <v-list-item v-if="!diff.categories.length" class="text-medium-emphasis"
              >No stock items were on record here.</v-list-item
            >
          </v-list>
          <v-card-text class="d-flex flex-wrap ga-2 align-center">
            <span class="text-body-2 text-medium-emphasis">Found something not listed?</span>
            <v-select
              v-model="addType"
              :items="typeItems"
              label="Type"
              density="compact"
              hide-details
              style="max-width: 180px"
            />
            <v-select
              v-model="addCat"
              :items="catItems"
              label="Category"
              density="compact"
              hide-details
              style="max-width: 180px"
            />
            <v-btn :disabled="!addCat" @click="addLine">Add line</v-btn>
          </v-card-text>
        </v-card>
        <v-card v-if="diff.assets.length" variant="outlined" title="Equipment" class="mb-4">
          <v-list>
            <v-list-item v-for="a in diff.assets" :key="a.assetId">
              <div class="d-flex flex-wrap align-center ga-2">
                <div class="mr-auto">
                  <router-link :to="`/equipment/${a.assetId}`">{{ a.tag }}</router-link>
                  {{ a.name }}
                </div>
                <v-btn-toggle v-model="results[a.assetId]" density="compact" divided>
                  <v-btn value="present" color="success">Present</v-btn>
                  <v-btn value="damaged" color="warning">Damaged</v-btn>
                  <v-btn value="missing" color="error">Missing</v-btn>
                </v-btn-toggle>
              </div>
              <v-text-field
                v-model="notes[a.assetId]"
                placeholder="Note (optional)"
                density="compact"
                variant="plain"
                hide-details
              />
            </v-list-item>
          </v-list>
        </v-card>
        <v-alert v-if="error" v-reveal type="error" density="compact" class="mb-2">{{
          error
        }}</v-alert>
        <div class="d-flex flex-wrap ga-2 align-center">
          <span v-if="message" class="text-success">{{ message }}</span>
          <v-spacer />
          <v-btn
            v-if="auth.hasRole('admin')"
            variant="text"
            color="error"
            :disabled="busy"
            @click="cancel"
            >Cancel check</v-btn
          >
          <v-btn :loading="busy" @click="save">Save progress</v-btn>
          <v-btn color="primary" variant="flat" :loading="busy" @click="submit"
            >Submit for review</v-btn
          >
        </div>
      </template>

      <!-- Review / result -->
      <template v-else>
        <v-alert v-if="check.status === 'counting'" type="info" variant="tonal" class="mb-4">
          Being counted by {{ check.locationName }}.
        </v-alert>
        <v-card variant="outlined" title="Stock items" class="mb-4">
          <v-table density="compact">
            <thead>
              <tr>
                <th>Item</th>
                <th class="text-end">Expected</th>
                <th class="text-end">Counted</th>
                <th class="text-end">Difference</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="l in diff.categories"
                :key="l.categoryId"
                :class="l.delta ? 'bg-orange-lighten-5' : ''"
              >
                <td>{{ l.label }}</td>
                <td class="text-end">{{ l.expected }}</td>
                <td class="text-end">{{ l.counted ?? '—' }}</td>
                <td class="text-end font-weight-medium">
                  {{ l.counted == null ? '' : signed(l.delta) }}
                </td>
                <td>{{ l.note }}</td>
              </tr>
              <tr v-if="!diff.categories.length">
                <td colspan="5" class="text-medium-emphasis">No stock items.</td>
              </tr>
            </tbody>
          </v-table>
        </v-card>
        <v-card v-if="diff.assets.length" variant="outlined" title="Equipment" class="mb-4">
          <v-table density="compact">
            <tbody>
              <tr
                v-for="a in diff.assets"
                :key="a.assetId"
                :class="a.change ? 'bg-orange-lighten-5' : ''"
              >
                <td>
                  <router-link :to="`/equipment/${a.assetId}`">{{ a.tag }}</router-link>
                  {{ a.name }}
                </td>
                <td class="text-capitalize">{{ a.result ?? '—' }}</td>
                <td>{{ a.change ? RESULT_LABEL[a.change] : '' }}</td>
                <td>{{ a.note }}</td>
              </tr>
            </tbody>
          </v-table>
        </v-card>
        <v-card v-if="check.reviewNote" variant="outlined" class="mb-4">
          <v-card-text><strong>Review note:</strong> {{ check.reviewNote }}</v-card-text>
        </v-card>

        <v-card v-if="canConfirm" variant="tonal" color="primary" title="Review">
          <v-card-text>
            <p class="mb-2">
              {{ diff.changed }} difference{{ diff.changed === 1 ? '' : 's' }}. Confirming applies
              each difference to the quantity on record now and writes it to the item's history.
            </p>
            <v-textarea
              v-model="reviewNote"
              label="Reason (used where a line has no note)"
              rows="2"
              auto-grow
            />
            <v-alert v-if="error" v-reveal type="error" density="compact">{{ error }}</v-alert>
          </v-card-text>
          <v-card-actions class="flex-wrap">
            <v-btn
              v-if="auth.hasRole('admin')"
              variant="text"
              color="error"
              :disabled="busy"
              @click="cancel"
              >Cancel check</v-btn
            >
            <v-spacer />
            <v-btn v-if="auth.hasRole('admin')" :loading="busy" @click="sendBack"
              >Send back for recount</v-btn
            >
            <v-btn color="primary" variant="flat" :loading="busy" @click="confirm_"
              >Confirm adjustments</v-btn
            >
          </v-card-actions>
        </v-card>
      </template>
    </template>
  </v-container>
</template>
