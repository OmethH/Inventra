<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'
import AssetPhotos from '@/components/AssetPhotos.vue'
import SupplierPicker from '@/components/SupplierPicker.vue'
import { moveJob, nextMoves, repairerLabel, ageDays } from '@/services/jobs'
import { fmtDate, fmtDateTime, fmtLKR, underWarranty } from '@/shared/format'
import {
  JOB_STATUS_LABELS,
  OPEN_JOB_STATUSES,
  type Asset,
  type Job,
  type JobLogEntry,
  type JobStatus,
  type UserProfile,
} from '@/shared/types'

const route = useRoute()
const auth = useAuth()
const job = ref<(Job & { id: string }) | null>(null)
const log = ref<(JobLogEntry & { id: string })[]>([])
const missing = ref(false)
let unsubs: Unsubscribe[] = []

watch(
  () => route.params.id as string,
  (id) => {
    unsubs.forEach((u) => u())
    job.value = null
    missing.value = false
    unsubs = [
      onSnapshot(
        doc(db, 'jobs', id),
        (s) => {
          job.value = s.exists() ? { id: s.id, ...(s.data() as Job) } : null
          missing.value = !s.exists()
        },
        () => (missing.value = true),
      ),
      onSnapshot(
        query(collection(db, 'jobs', id, 'log'), orderBy('at')),
        (s) =>
          (log.value = s.docs
            .map((d) => ({ id: d.id, ...(d.data() as JobLogEntry) }))
            .filter((l) => l.at)),
        () => (log.value = []),
      ),
    ]
  },
  { immediate: true },
)
onScopeDispose(() => unsubs.forEach((u) => u()))

// Warranty (Phase 4 E): the machine's supplier fixes it free while the warranty runs.
const asset = ref<Asset | null>(null)
let unsubAsset: Unsubscribe | null = null
watch(
  () => job.value?.assetId,
  (id) => {
    unsubAsset?.()
    asset.value = null
    if (id)
      unsubAsset = onSnapshot(
        doc(db, 'assets', id),
        (s) => (asset.value = (s.data() as Asset) ?? null),
        () => (asset.value = null), // technicians cannot read equipment records
      )
  },
)
onScopeDispose(() => unsubAsset?.())
const warranty = computed(() => (asset.value && underWarranty(asset.value) ? asset.value : null))
const canAssignWarranty = computed(
  () =>
    !!warranty.value?.supplierId &&
    auth.hasRole('admin') &&
    ['reported', 'assigned'].includes(job.value!.status) &&
    job.value!.supplierId !== warranty.value.supplierId,
)
async function assignToWarrantySupplier() {
  const j = job.value!
  const a = warranty.value!
  const name = a.supplierName || 'Warranty supplier'
  error.value = ''
  try {
    await moveJob(
      j.id,
      j.status,
      'assigned',
      {
        note: `Under warranty until ${fmtDate(new Date(a.warrantyEndDate + 'T12:00:00Z'))}`,
        assignedTo: { userId: null, name, company: name },
        supplierId: a.supplierId,
      },
      auth.actor(),
    )
  } catch (e) {
    error.value = (e as Error).message
  }
}

const me = computed(() => ({
  uid: auth.user?.uid ?? '',
  roles: auth.roles,
  locationIds: auth.locationIds,
}))
const moves = computed(() => (job.value?.createdAt ? nextMoves(job.value, me.value) : []))
const isOpen = computed(() => !!job.value && OPEN_JOB_STATUSES.includes(job.value.status))
const canAddPhotos = computed(
  () => isOpen.value && (auth.hasRole('admin') || job.value?.createdBy.id === auth.user?.uid),
)
const itemLink = computed(() =>
  !job.value
    ? ''
    : job.value.kind === 'asset'
      ? `/equipment/${job.value.assetId}`
      : `/stock/categories/${job.value.categoryId}`,
)
const MOVE_LABELS: Record<JobStatus, string> = {
  reported: '',
  assigned: 'Assign',
  in_progress: 'Start work',
  waiting_for_parts: 'Waiting for parts',
  completed: 'Mark completed',
  closed: 'Confirm and close',
  cancelled: 'Cancel job',
}
const moveLabel = (to: JobStatus) =>
  to === 'assigned' && job.value?.assignedTo
    ? 'Reassign'
    : to === 'in_progress' && job.value?.status === 'waiting_for_parts'
      ? 'Parts arrived, resume'
      : MOVE_LABELS[to]

// ---- action dialog
const dialog = ref(false)
const target = ref<JobStatus>('assigned')
const note = ref('')
const external = ref(false)
const techId = ref('')
const company = ref('')
const vendorName = ref('')
const supplierId = ref<string | null>(null)
const workDone = ref('')
const partsUsed = ref('')
const cost = ref<number | string | null>(null)
const cancelReason = ref('')
const error = ref('')
const saving = ref(false)
const technicians = ref<(UserProfile & { id: string })[]>([])

async function startMove(to: JobStatus) {
  const j = job.value!
  target.value = to
  note.value = ''
  error.value = ''
  external.value = !!j.assignedTo && !j.assignedTo.userId
  techId.value = j.assignedTo?.userId ?? ''
  company.value = j.assignedTo?.company ?? ''
  vendorName.value = j.assignedTo && !j.assignedTo.userId ? j.assignedTo.name : ''
  supplierId.value = j.supplierId ?? null
  workDone.value = j.workDone
  partsUsed.value = j.partsUsed
  cost.value = j.cost
  cancelReason.value = ''
  dialog.value = true
  if (to === 'assigned' && !technicians.value.length) {
    const s = await getDocs(
      query(collection(db, 'users'), where('roles', 'array-contains', 'technician')),
    )
    technicians.value = s.docs
      .map((d) => ({ id: d.id, ...(d.data() as UserProfile) }))
      .filter((u) => u.active)
      .sort((a, b) => a.name.localeCompare(b.name))
  }
}
const showWork = computed(() =>
  ['in_progress', 'waiting_for_parts', 'completed'].includes(target.value),
)

async function confirmMove() {
  const j = job.value!
  error.value = ''
  saving.value = true
  try {
    const c = cost.value === '' || cost.value == null ? null : Number(cost.value)
    const tech = technicians.value.find((t) => t.id === techId.value)
    await moveJob(
      j.id,
      j.status,
      target.value,
      {
        note: note.value,
        ...(target.value === 'assigned'
          ? {
              assignedTo: external.value
                ? {
                    userId: null,
                    name: vendorName.value || company.value,
                    company: company.value || null,
                  }
                : {
                    userId: tech?.id ?? null,
                    name: tech?.name ?? '',
                    company: company.value || null,
                  },
              supplierId: external.value ? supplierId.value : null,
            }
          : {}),
        ...(showWork.value
          ? { workDone: workDone.value, partsUsed: partsUsed.value, cost: c }
          : {}),
        ...(target.value === 'cancelled' ? { cancelReason: cancelReason.value } : {}),
      },
      auth.actor(),
    )
    dialog.value = false
  } catch (e) {
    error.value =
      (e as { code?: string }).code === 'permission-denied'
        ? 'You are not allowed to make this change now. Reload the page and try again.'
        : (e as Error).message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <v-container fluid style="max-width: 1100px">
    <v-btn variant="text" prepend-icon="mdi-arrow-left" to="/jobs" class="mb-2">Jobs</v-btn>
    <v-alert v-if="missing" type="info" variant="tonal"
      >Job not found, or you cannot see it.</v-alert
    >
    <template v-else-if="job && job.createdAt">
      <div class="d-flex flex-wrap align-center ga-2 mb-4">
        <h1 class="text-h5">{{ job.jobNo }}</h1>
        <v-chip color="primary">{{ JOB_STATUS_LABELS[job.status] }}</v-chip>
        <v-chip v-if="job.priority === 'urgent'" color="error">Urgent</v-chip>
        <v-chip
          v-if="job.outOfService"
          color="error"
          variant="outlined"
          prepend-icon="mdi-power-plug-off"
        >
          Out of service
        </v-chip>
        <v-spacer />
        <v-btn
          v-for="to in moves"
          :key="to"
          :color="to === 'cancelled' ? 'error' : 'primary'"
          :variant="to === 'cancelled' ? 'outlined' : 'flat'"
          @click="startMove(to)"
        >
          {{ moveLabel(to) }}
        </v-btn>
      </div>

      <v-alert
        v-if="warranty"
        type="success"
        variant="tonal"
        icon="mdi-shield-check"
        class="mb-4"
        :title="`Under warranty until ${fmtDate(new Date(warranty.warrantyEndDate + 'T12:00:00Z'))}`"
      >
        {{
          warranty.supplierName
            ? `Supplier: ${warranty.supplierName}. Ask them to repair it under warranty.`
            : 'No supplier recorded on this machine.'
        }}
        <template v-if="canAssignWarranty" #append>
          <v-btn color="success" variant="flat" @click="assignToWarrantySupplier">
            Assign to {{ warranty.supplierName }}
          </v-btn>
        </template>
      </v-alert>
      <v-alert v-if="error && !dialog" type="error" density="compact" class="mb-4">{{
        error
      }}</v-alert>

      <v-row>
        <v-col cols="12" md="6">
          <v-card variant="outlined">
            <v-table density="compact">
              <tbody>
                <tr>
                  <th>Item</th>
                  <td>
                    <router-link :to="itemLink">{{ job.itemLabel }}</router-link>
                    <span v-if="job.quantity"> × {{ job.quantity }}</span>
                  </td>
                </tr>
                <tr>
                  <th>Location</th>
                  <td>{{ job.locationName }}</td>
                </tr>
                <tr>
                  <th>Reported</th>
                  <td>{{ fmtDateTime(job.createdAt.toDate()) }} by {{ job.createdBy.name }}</td>
                </tr>
                <tr>
                  <th>Priority</th>
                  <td class="text-capitalize">{{ job.priority }}</td>
                </tr>
                <tr>
                  <th>Days open</th>
                  <td>{{ ageDays(job) }}</td>
                </tr>
                <tr>
                  <th>Assigned to</th>
                  <td>{{ repairerLabel(job.assignedTo) || '—' }}</td>
                </tr>
                <tr v-if="job.workDone">
                  <th>Work done</th>
                  <td>{{ job.workDone }}</td>
                </tr>
                <tr v-if="job.partsUsed">
                  <th>Parts used</th>
                  <td>{{ job.partsUsed }}</td>
                </tr>
                <tr v-if="job.cost != null">
                  <th>Cost</th>
                  <td>{{ fmtLKR(job.cost) }}</td>
                </tr>
                <tr v-if="job.closedAt">
                  <th>{{ job.status === 'cancelled' ? 'Cancelled' : 'Closed' }}</th>
                  <td>{{ fmtDateTime(job.closedAt.toDate()) }} by {{ job.closedBy?.name }}</td>
                </tr>
                <tr v-if="job.cancelReason">
                  <th>Reason</th>
                  <td>{{ job.cancelReason }}</td>
                </tr>
              </tbody>
            </v-table>
          </v-card>
          <v-card title="Problem" variant="outlined" class="mt-4">
            <v-card-text style="white-space: pre-wrap">{{ job.problem }}</v-card-text>
          </v-card>
          <AssetPhotos :asset-id="job.id" parent="jobs" :can-add="canAddPhotos" class="mt-4" />
        </v-col>
        <v-col cols="12" md="6">
          <v-card title="Status timeline" variant="outlined">
            <v-card-text>
              <v-timeline side="end" density="compact" align="start">
                <v-timeline-item v-for="l in log" :key="l.id" size="x-small" dot-color="primary">
                  <div class="font-weight-medium">{{ JOB_STATUS_LABELS[l.status] }}</div>
                  <div class="text-caption text-medium-emphasis">
                    {{ fmtDateTime(l.at.toDate()) }} · {{ l.by.name }}
                  </div>
                  <div v-if="l.note" class="text-body-2">{{ l.note }}</div>
                </v-timeline-item>
              </v-timeline>
            </v-card-text>
          </v-card>
        </v-col>
      </v-row>

      <v-dialog v-model="dialog" max-width="520" :fullscreen="$vuetify.display.xs" scrollable>
        <v-card :title="moveLabel(target)">
          <v-card-text>
            <template v-if="target === 'assigned'">
              <v-switch
                v-model="external"
                label="External service company"
                color="primary"
                hide-details
              />
              <v-select
                v-if="!external"
                v-model="techId"
                :items="technicians.map((t) => ({ title: t.name, value: t.id }))"
                label="Technician"
                no-data-text="No active technician users. Add one under Users."
              />
              <template v-else>
                <SupplierPicker
                  v-model="supplierId"
                  kind="servicing"
                  label="Service supplier (optional)"
                  @picked="(p) => p && (company = p.name)"
                />
                <v-text-field v-model="vendorName" label="Contact person (optional)" />
              </template>
              <v-text-field
                v-model="company"
                :label="external ? 'Company' : 'Company (optional)'"
              />
            </template>
            <template v-if="showWork">
              <v-textarea
                v-model="workDone"
                :label="target === 'completed' ? 'Work done (required)' : 'Work done so far'"
                rows="2"
                auto-grow
              />
              <v-text-field v-model="partsUsed" label="Parts used" />
              <v-text-field v-model="cost" label="Cost" prefix="LKR" type="number" min="0" />
            </template>
            <v-textarea
              v-if="target === 'cancelled'"
              v-model="cancelReason"
              label="Reason for cancelling"
              rows="2"
            />
            <p v-if="target === 'closed'" class="mb-2">
              The repair is written into the item's history<template
                v-if="job.outOfService && job.kind === 'asset'"
                >, and the machine goes back in use</template
              >.
            </p>
            <v-text-field v-if="target !== 'cancelled'" v-model="note" label="Note (optional)" />
            <v-alert v-if="error" v-reveal type="error" density="compact">{{ error }}</v-alert>
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn @click="dialog = false">Back</v-btn>
            <v-btn color="primary" variant="flat" :loading="saving" @click="confirmMove"
              >Confirm</v-btn
            >
          </v-card-actions>
        </v-card>
      </v-dialog>
    </template>
    <v-progress-linear v-else indeterminate />
  </v-container>
</template>
