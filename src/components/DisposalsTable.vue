<script setup lang="ts">
import SelectAll from '@/components/SelectAll.vue'
import { useSaved } from '@/composables/useSaved'
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useAuth } from '@/stores/auth'
import { useDisposals, type DisposalRow } from '@/composables/useApprovals'
import ExportMenu from '@/components/ExportMenu.vue'
import { approveDisposal, rejectDisposal, withdrawDisposal } from '@/services/disposals'
import { fmtDate, fmtDateTime, fmtLKR } from '@/shared/format'
import { DISPOSAL_STATUS_LABELS, type DisposalStatus } from '@/shared/types'

/** Disposal requests. pendingOnly: the approvals queue with Approve / Reject. */
const props = defineProps<{ pendingOnly?: boolean }>()
const auth = useAuth()
const route = useRoute()
const { rows, loading } = useDisposals(computed(() => ({ pendingOnly: props.pendingOnly })))
const statusFilter = useSaved<DisposalStatus[]>('statusFilter', [])
const outcomeFilter = useSaved<string[]>('outcomeFilter', [])
const dateFrom = useSaved('dateFrom', '')
const dateTo = useSaved('dateTo', '')
const day = (d: DisposalRow) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(d.createdAt.toDate())
const filtered = computed(() =>
  rows.value.filter(
    (d) =>
      (!statusFilter.value.length || statusFilter.value.includes(d.status)) &&
      (!outcomeFilter.value.length || outcomeFilter.value.includes(d.outcome)) &&
      (!dateFrom.value || day(d) >= dateFrom.value) &&
      (!dateTo.value || day(d) <= dateTo.value),
  ),
)
defineExpose({ filtered })
const highlighted = computed(() => route.query.disposal as string | undefined)
const sold = computed(() =>
  filtered.value
    .filter((d) => d.status === 'approved' && d.outcome === 'sold')
    .reduce((s, d) => s + (d.amount ?? 0), 0),
)
const statusItems = Object.entries(DISPOSAL_STATUS_LABELS).map(([value, title]) => ({
  value,
  title,
}))
const outcomeItems = [
  { value: 'scrapped', title: 'Scrapped' },
  { value: 'sold', title: 'Sold' },
]
const color = (s: DisposalStatus) =>
  ({ pending: 'orange', approved: 'success', rejected: 'error', withdrawn: 'grey' })[s]
const what = (d: DisposalRow) => (d.quantity ? `${d.quantity} x ${d.itemLabel}` : d.itemLabel)

const acting = ref<{ d: DisposalRow; decision: 'approved' | 'rejected' } | null>(null)
const note = ref('')
const error = ref('')
const busy = ref(false)
async function decide() {
  const { d, decision } = acting.value!
  error.value = ''
  busy.value = true
  try {
    if (decision === 'approved') await approveDisposal(d, note.value, auth.approver())
    else await rejectDisposal(d, note.value, auth.approver())
    acting.value = null
    note.value = ''
  } catch (e) {
    error.value =
      (e as { code?: string }).code === 'permission-denied'
        ? 'Only approvers can do this.'
        : (e as Error).message
  } finally {
    busy.value = false
  }
}
async function withdraw(d: DisposalRow) {
  if (confirm(`Withdraw the disposal request for ${what(d)}?`))
    await withdrawDisposal(d, auth.actor()).catch((e) => alert((e as Error).message))
}

const exportRows = () => [
  [
    'Requested',
    'Item',
    'From',
    'Outcome',
    'Buyer',
    'Amount (LKR)',
    'Reason',
    'Requested by',
    'Status',
    'Decided by',
    'Designation',
    'Decided',
    'Note / reason',
    'Transfer',
  ],
  ...filtered.value.map((d) => [
    fmtDateTime(d.createdAt.toDate()),
    what(d),
    d.fromLocationName,
    d.outcome,
    d.buyer ?? '',
    d.amount,
    d.reason,
    d.createdBy.name,
    DISPOSAL_STATUS_LABELS[d.status],
    d.decision?.by.name ?? '',
    d.decision?.by.designation ?? '',
    d.decision ? fmtDateTime(d.decision.at.toDate()) : '',
    d.decision?.note ?? '',
    d.transferNo ?? '',
  ]),
]
</script>

<template>
  <div>
    <div class="d-flex flex-wrap align-center ga-2 mb-2">
      <template v-if="!pendingOnly">
        <v-select
          v-model="statusFilter"
          :items="statusItems"
          label="Status"
          multiple
          clearable
          density="compact"
          hide-details
          style="min-width: 150px; max-width: 240px"
        >
          <template #prepend-item
            ><SelectAll v-model="statusFilter" :items="statusItems"
          /></template>
        </v-select>
        <v-select
          v-model="outcomeFilter"
          :items="outcomeItems"
          label="Outcome"
          multiple
          clearable
          density="compact"
          hide-details
          style="min-width: 140px; max-width: 220px"
        >
          <template #prepend-item
            ><SelectAll v-model="outcomeFilter" :items="outcomeItems"
          /></template>
        </v-select>
        <v-text-field
          v-model="dateFrom"
          type="date"
          label="From"
          density="compact"
          hide-details
          style="max-width: 160px"
        />
        <v-text-field
          v-model="dateTo"
          type="date"
          label="To"
          density="compact"
          hide-details
          style="max-width: 160px"
        />
        <v-spacer />
        <span class="text-body-2 text-medium-emphasis"
          >Sale income (approved): {{ fmtLKR(sold) }}</span
        >
      </template>
      <ExportMenu name="disposals" :rows="exportRows" />
    </div>
    <v-progress-linear v-if="loading" indeterminate />
    <p v-else-if="!filtered.length" class="text-medium-emphasis">
      {{ pendingOnly ? 'No disposal requests waiting.' : 'No disposals.' }}
    </p>
    <v-card
      v-for="d in filtered"
      :key="d.id"
      variant="outlined"
      class="mb-2"
      :color="d.id === highlighted ? 'primary' : undefined"
    >
      <v-card-text class="d-flex flex-wrap align-center ga-2">
        <div class="mr-auto">
          <div class="font-weight-medium">
            <router-link v-if="d.assetId" :to="`/equipment/${d.assetId}`">{{
              what(d)
            }}</router-link>
            <template v-else>{{ what(d) }}</template>
            · {{ d.fromLocationName }} →
            {{ d.outcome === 'sold' ? `sell to ${d.buyer} for ${fmtLKR(d.amount ?? 0)}` : 'scrap' }}
          </div>
          <div class="text-body-2">{{ d.reason }}</div>
          <div class="text-caption text-medium-emphasis">
            Requested by {{ d.createdBy.name }}, {{ fmtDate(d.createdAt.toDate()) }}
            <template v-if="d.decision">
              · {{ DISPOSAL_STATUS_LABELS[d.status] }} by {{ d.decision.by.name }}
              <template v-if="d.decision.by.designation"
                >({{ d.decision.by.designation }})</template
              >
              {{ fmtDate(d.decision.at.toDate())
              }}<template v-if="d.decision.note">: {{ d.decision.note }}</template>
            </template>
            <template v-if="d.transferNo">
              ·
              <router-link :to="`/transfers?open=${d.transferId}`">{{
                d.transferNo
              }}</router-link></template
            >
          </div>
        </div>
        <v-chip size="small" :color="color(d.status)">{{
          DISPOSAL_STATUS_LABELS[d.status]
        }}</v-chip>
        <template v-if="d.status === 'pending'">
          <template v-if="auth.hasRole('approver')">
            <v-btn color="success" size="small" @click="acting = { d, decision: 'approved' }"
              >Approve</v-btn
            >
            <v-btn
              color="error"
              variant="outlined"
              size="small"
              @click="acting = { d, decision: 'rejected' }"
              >Reject</v-btn
            >
          </template>
          <v-btn v-if="auth.hasRole('admin')" size="small" variant="text" @click="withdraw(d)"
            >Withdraw</v-btn
          >
        </template>
      </v-card-text>
    </v-card>

    <v-dialog :model-value="!!acting" max-width="480" @update:model-value="acting = null">
      <v-card
        v-if="acting"
        :title="acting.decision === 'approved' ? 'Approve disposal' : 'Reject disposal'"
      >
        <v-card-text>
          <p class="mb-2">
            {{ what(acting.d) }} at {{ acting.d.fromLocationName }}:
            {{
              acting.d.outcome === 'sold'
                ? `sell to ${acting.d.buyer} for ${fmtLKR(acting.d.amount ?? 0)}`
                : 'scrap'
            }}.
            <template v-if="acting.decision === 'approved'">It moves to Scrap now.</template>
            Recorded as
            <strong
              >{{ auth.profile?.name
              }}<template v-if="auth.profile?.designation">
                ({{ auth.profile.designation }})</template
              ></strong
            >.
          </p>
          <v-textarea
            v-model="note"
            :label="acting.decision === 'approved' ? 'Note (optional)' : 'Reason (required)'"
            rows="2"
            auto-grow
          />
          <v-alert v-if="error" v-reveal type="error" density="compact">{{ error }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="acting = null">Back</v-btn>
          <v-btn
            :color="acting.decision === 'approved' ? 'success' : 'error'"
            variant="flat"
            :loading="busy"
            @click="decide"
          >
            {{ acting.decision === 'approved' ? 'Approve' : 'Reject' }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
