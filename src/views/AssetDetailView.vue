<script setup lang="ts">
import ExportMenu from '@/components/ExportMenu.vue'
import { computed, onScopeDispose, ref, watch } from 'vue'
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore'
import { db } from '@/firebase'
import { useRoute } from 'vue-router'
import { useAuth } from '@/stores/auth'
import type { AssetRow } from '@/composables/useAssets'
import AssetDialog from '@/components/AssetDialog.vue'
import AssetPhotos from '@/components/AssetPhotos.vue'
import TransferDialog from '@/components/TransferDialog.vue'
import ReportProblemDialog from '@/components/ReportProblemDialog.vue'
import { useJobs } from '@/composables/useJobs'
import { useDisposals } from '@/composables/useApprovals'
import { usePlans } from '@/composables/usePlans'
import { useStockChecks } from '@/composables/useStockChecks'
import { updated } from '@/lib/audit'
import { nextDue } from '@/services/maintenance'
import { downtimeDays, repairerLabel } from '@/services/jobs'
import { JOB_STATUS_LABELS, OPEN_JOB_STATUSES } from '@/shared/types'
import { fmtDate, fmtLKR, historySheet, historyText, isoDate } from '@/shared/format'
import { ASSET_STATUS_LABELS, type Asset, type HistoryEntry } from '@/shared/types'

const props = defineProps<{ id: string }>()
/** Opened from a QR label (Phase 4 B): show the quick actions first. */
const route = useRoute()
const scanned = computed(() => route.query.scan === '1')
const auth = useAuth()
const asset = ref<AssetRow | null>(null)
const history = ref<(HistoryEntry & { id: string })[]>([])
const historyLoaded = ref(false)
const state = ref<'loading' | 'ok' | 'missing'>('loading')
const dialog = ref(false)
const transferDialog = ref(false)
const reportDialog = ref(false)
const disposeDialog = ref(false)
const { rows: pendingDisposals } = useDisposals(
  computed(() => ({ assetId: props.id, pendingOnly: true })),
)
const { rows: jobs } = useJobs(computed(() => ({ assetId: props.id })))
const openJobs = computed(() => jobs.value.filter((j) => OPEN_JOB_STATUSES.includes(j.status)))
const downtime = computed(() => downtimeDays(jobs.value))
// Open stock check at this machine's location that lists it (Phase 4 A): mark it from the scan.
const { rows: openChecks } = useStockChecks(
  computed(() => ({ locationId: asset.value?.locationId ?? '__none__', openOnly: true })),
)
const countCheck = computed(() =>
  openChecks.value.find(
    (c) =>
      c.status === 'counting' &&
      props.id in c.assets &&
      (auth.hasRole('admin') || auth.locationIds.includes(c.locationId)),
  ),
)
const countError = ref('')
async function markCounted(result: 'present' | 'damaged' | 'missing') {
  countError.value = ''
  await updateDoc(doc(db, 'stockChecks', countCheck.value!.id), {
    [`assetResults.${props.id}`]: result,
    ...updated(auth.actor()),
  }).catch((e) => (countError.value = (e as Error).message))
}
// Next preventive maintenance across the plans that cover this machine (Phase 4 D).
const { rows: plans } = usePlans()
const nextMaintenance = computed(() => {
  const a = asset.value
  if (!a || ['scrapped', 'sold'].includes(a.status)) return null
  return (
    plans.value
      .filter(
        (p) => p.active && (p.assetId === a.id || (!p.assetId && p.itemTypeId === a.itemTypeId)),
      )
      .map((p) => ({
        task: p.task,
        ...nextDue(
          p,
          jobs.value.filter((j) => j.maintenance?.planId === p.id),
        ),
      }))
      .sort((x, y) => x.date.localeCompare(y.date))[0] ?? null
  )
})
const canReport = computed(
  () =>
    !!asset.value &&
    !['scrapped', 'sold'].includes(asset.value.status) &&
    (auth.hasRole('admin') ||
      (auth.hasRole('location_manager') && auth.locationIds.includes(asset.value.locationId))),
)
let unsubs: Unsubscribe[] = []

watch(
  () => props.id,
  (id) => {
    unsubs.forEach((u) => u())
    state.value = 'loading'
    const ref = doc(db, 'assets', id)
    unsubs = [
      onSnapshot(
        ref,
        (s) => {
          asset.value = s.exists() ? { id: s.id, ...(s.data() as Asset) } : null
          state.value = s.exists() ? 'ok' : 'missing'
        },
        () => (state.value = 'missing'), // permission denied looks the same as not found
      ),
      onSnapshot(
        query(collection(ref, 'history'), orderBy('at', 'desc')),
        (s) => {
          history.value = s.docs.map((d) => ({ id: d.id, ...(d.data() as HistoryEntry) }))
          historyLoaded.value = true
        },
        () => {
          history.value = []
          historyLoaded.value = true
        },
      ),
    ]
  },
  { immediate: true },
)
onScopeDispose(() => unsubs.forEach((u) => u()))

// History entries written in this session have a pending server timestamp for a moment.
const settled = computed(() => history.value.filter((h) => h.at))
const details = computed(() => {
  const a = asset.value
  if (!a) return []
  const date = (d: string | null) => (d ? fmtDate(new Date(d + 'T12:00:00Z')) : '—')
  return [
    ['Type', a.itemTypeName],
    ['Location', a.locationName],
    ['Brand / model', [a.brand, a.model].filter(Boolean).join(' ') || '—'],
    ['Serial number', a.serialNo || '—'],
    ['Condition', a.condition || '—'],
    ['Purchase date', date(a.purchaseDate)],
    ['Purchase cost', a.purchaseCost == null ? '—' : fmtLKR(a.purchaseCost)],
    ['Warranty ends', date(a.warrantyEndDate)],
    ['Supplier', a.supplierName || a.supplierId || '—'],
    ...(nextMaintenance.value
      ? [
          [
            'Next maintenance',
            `${date(nextMaintenance.value.date)}: ${nextMaintenance.value.task}${
              nextMaintenance.value.open
                ? ' (job open)'
                : nextMaintenance.value.date < isoDate()
                  ? ' (overdue)'
                  : ''
            }`,
          ],
        ]
      : []),
  ]
})
</script>

<template>
  <v-container fluid>
    <v-btn variant="text" prepend-icon="mdi-arrow-left" to="/equipment" class="mb-2"
      >Equipment</v-btn
    >
    <v-progress-linear v-if="state === 'loading'" indeterminate />
    <v-alert v-else-if="state === 'missing'" type="info" variant="tonal">
      Equipment not found, or you do not have access to it.
    </v-alert>

    <template v-else-if="asset">
      <div class="d-flex align-start flex-wrap ga-2 mb-4">
        <div class="mr-auto">
          <h1 class="text-h5">{{ asset.assetTag }} · {{ asset.name }}</h1>
          <v-chip size="small" class="mt-1">{{ ASSET_STATUS_LABELS[asset.status] }}</v-chip>
          <v-chip v-if="asset.transit" size="small" color="info" class="mt-1 ml-1">
            In transit ({{ asset.transit.transferNo }} from {{ asset.transit.fromLocationName }})
          </v-chip>
          <v-chip
            v-if="pendingDisposals.length"
            size="small"
            color="warning"
            class="mt-1 ml-1"
            :to="auth.hasRole('admin', 'approver') ? '/approvals' : undefined"
          >
            Disposal pending ({{ pendingDisposals[0].outcome === 'sold' ? 'sell' : 'scrap' }})
          </v-chip>
          <div v-if="asset.supplierName" class="text-body-2 text-medium-emphasis mt-1">
            Supplier:
            <router-link
              v-if="asset.supplierId && auth.hasRole('admin', 'approver')"
              :to="`/suppliers/${asset.supplierId}`"
              >{{ asset.supplierName }}</router-link
            >
            <template v-else>{{ asset.supplierName }}</template>
          </div>
        </div>
        <div class="d-flex ga-2 flex-wrap">
          <v-btn
            v-if="canReport"
            prepend-icon="mdi-alert-circle-outline"
            @click="reportDialog = true"
          >
            Report a problem
          </v-btn>
        </div>
        <div v-if="auth.hasRole('admin')" class="d-flex ga-2">
          <v-btn
            v-if="asset.status !== 'scrapped' && asset.status !== 'sold'"
            prepend-icon="mdi-swap-horizontal"
            @click="transferDialog = true"
          >
            Transfer
          </v-btn>
          <v-btn
            v-if="
              asset.status !== 'scrapped' && asset.status !== 'sold' && !pendingDisposals.length
            "
            prepend-icon="mdi-delete-variant"
            @click="disposeDialog = true"
          >
            Dispose
          </v-btn>
          <v-btn prepend-icon="mdi-pencil" @click="dialog = true">Edit</v-btn>
        </div>
      </div>

      <v-card v-if="scanned" variant="tonal" color="primary" class="mb-4" title="Quick actions">
        <v-card-text class="d-flex flex-wrap ga-2">
          <v-btn prepend-icon="mdi-history" href="#history">View history</v-btn>
          <v-btn
            v-if="canReport"
            prepend-icon="mdi-alert-circle-outline"
            @click="reportDialog = true"
            >Report a problem</v-btn
          >
        </v-card-text>
        <v-card-text v-if="countCheck" class="pt-0">
          <div class="text-body-2 mb-1">
            Stock check
            <router-link :to="`/stock-checks/${countCheck.id}`">{{
              countCheck.checkNo
            }}</router-link>:
            <strong v-if="countCheck.assetResults[id]"
              >marked {{ countCheck.assetResults[id] }}</strong
            >
            <span v-else>not marked yet</span>
          </div>
          <v-btn-toggle
            :model-value="countCheck.assetResults[id]"
            density="compact"
            divided
            @update:model-value="markCounted"
          >
            <v-btn value="present" color="success">Present</v-btn>
            <v-btn value="damaged" color="warning">Damaged</v-btn>
          </v-btn-toggle>
          <div v-if="countError" class="text-error text-body-2">{{ countError }}</div>
        </v-card-text>
      </v-card>

      <v-alert
        v-for="j in openJobs"
        :key="j.id"
        :type="j.outOfService || j.priority === 'urgent' ? 'error' : 'warning'"
        variant="tonal"
        density="compact"
        class="mb-2"
      >
        <router-link :to="`/jobs/${j.id}`">{{ j.jobNo }}</router-link>
        · {{ JOB_STATUS_LABELS[j.status]
        }}<template v-if="j.assignedTo"> · {{ repairerLabel(j.assignedTo) }}</template> ·
        {{ j.problem }}
      </v-alert>
      <div v-if="jobs.length" class="text-body-2 text-medium-emphasis mb-4">
        {{ jobs.length }} repair job{{ jobs.length === 1 ? '' : 's' }} · downtime
        {{ downtime }} day{{ downtime === 1 ? '' : 's' }} out of service
      </div>
      <v-row>
        <v-col cols="12" md="5">
          <v-card title="Details" variant="outlined">
            <v-table density="compact">
              <tbody>
                <tr v-for="[k, v] in details" :key="k">
                  <td class="text-medium-emphasis" style="width: 40%">{{ k }}</td>
                  <td>{{ v }}</td>
                </tr>
              </tbody>
            </v-table>
            <v-card-text v-if="asset.notes" class="text-body-2">{{ asset.notes }}</v-card-text>
          </v-card>
          <AssetPhotos :asset-id="asset.id" class="mt-4" />
        </v-col>
        <v-col cols="12" md="7">
          <v-card id="history" title="History" variant="outlined">
            <template #append>
              <ExportMenu :name="`history-${asset.assetTag}`" :rows="() => historySheet(settled)" />
            </template>
            <v-card-text>
              <v-timeline v-if="settled.length" side="end" density="compact" align="start">
                <v-timeline-item
                  v-for="h in settled"
                  :key="h.id"
                  size="x-small"
                  :dot-color="h.type === 'transfer' ? 'primary' : 'grey'"
                >
                  {{ historyText(h) }}
                </v-timeline-item>
              </v-timeline>
              <div v-else class="text-medium-emphasis">
                {{ historyLoaded ? 'No history yet.' : 'Loading history…' }}
              </div>
            </v-card-text>
          </v-card>
        </v-col>
      </v-row>
    </template>

    <AssetDialog v-model="dialog" :asset="asset" />
    <TransferDialog
      v-if="asset"
      v-model="disposeDialog"
      :from-id="asset.locationId"
      :asset-id="asset.id"
      to-id="scrap"
    />
    <ReportProblemDialog
      v-if="asset"
      v-model="reportDialog"
      :location-id="asset.locationId"
      :asset-id="asset.id"
    />
    <TransferDialog
      v-if="asset"
      v-model="transferDialog"
      :from-id="asset.locationId"
      :asset-id="asset.id"
    />
  </v-container>
</template>
