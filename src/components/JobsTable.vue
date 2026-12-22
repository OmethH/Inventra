<script setup lang="ts">
import SelectAll from '@/components/SelectAll.vue'
import { useSaved } from '@/composables/useSaved'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useJobs, type JobRow } from '@/composables/useJobs'
import { useAuth } from '@/stores/auth'
import ExportMenu from '@/components/ExportMenu.vue'
import { ageDays, repairerLabel } from '@/services/jobs'
import { fmtDate, fmtDateTime, isoDate } from '@/shared/format'
import {
  JOB_STATUS_LABELS,
  OPEN_JOB_STATUSES,
  type JobPriority,
  type JobStatus,
} from '@/shared/types'

/** Repair jobs, all the user may see or one location's. */
const props = defineProps<{ locationId?: string }>()
const auth = useAuth()
const router = useRouter()
const { rows, loading } = useJobs(computed(() => ({ locationId: props.locationId })))

const show = useSaved<'open' | 'all'>('show', 'open')
const statusFilter = useSaved<JobStatus[]>('statusFilter', [])
const locationFilter = useSaved<string[]>('locationFilter', [])
const assigneeFilter = useSaved<string[]>('assigneeFilter', [])
const priorityFilter = useSaved<JobPriority[]>('priorityFilter', [])
const dateFrom = useSaved('dateFrom', '')
const dateTo = useSaved('dateTo', '')
const search = useSaved('search', '')

const day = (j: JobRow) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(j.createdAt.toDate())
const assigneeKey = (j: JobRow) => j.assigneeId ?? j.assignedTo?.name ?? ''
const filtered = computed(() =>
  rows.value.filter(
    (j) =>
      (show.value === 'all' || OPEN_JOB_STATUSES.includes(j.status)) &&
      (!statusFilter.value.length || statusFilter.value.includes(j.status)) &&
      (!locationFilter.value.length || locationFilter.value.includes(j.locationId)) &&
      (!assigneeFilter.value.length || assigneeFilter.value.includes(assigneeKey(j))) &&
      (!priorityFilter.value.length || priorityFilter.value.includes(j.priority)) &&
      (!dateFrom.value || day(j) >= dateFrom.value) &&
      (!dateTo.value || day(j) <= dateTo.value) &&
      (!search.value ||
        `${j.jobNo} ${j.itemLabel} ${j.problem}`
          .toLowerCase()
          .includes(search.value.toLowerCase())),
  ),
)
defineExpose({ filtered })

const opts = <T extends string>(pairs: [T, string][]) =>
  [...new Map(pairs)].map(([value, title]) => ({ value, title }))
const locationItems = computed(() => opts(rows.value.map((j) => [j.locationId, j.locationName])))
const assigneeItems = computed(() =>
  opts(
    rows.value
      .filter((j) => j.assignedTo)
      .map((j) => [assigneeKey(j), repairerLabel(j.assignedTo)]),
  ),
)
const statusItems = Object.entries(JOB_STATUS_LABELS).map(([value, title]) => ({ value, title }))
const priorityItems = [
  { value: 'urgent', title: 'Urgent' },
  { value: 'normal', title: 'Normal' },
  { value: 'low', title: 'Low' },
]

const headers = computed(() => [
  { title: 'No', key: 'jobNo' },
  { title: 'Item', key: 'itemLabel' },
  ...(props.locationId ? [] : [{ title: 'Location', key: 'locationName' }]),
  { title: 'Reported', key: 'createdAt', value: (j: JobRow) => j.createdAt.toDate().getTime() },
  { title: 'Priority', key: 'priority' },
  { title: 'Status', key: 'status' },
  { title: 'Assigned to', key: 'assignedTo', value: (j: JobRow) => repairerLabel(j.assignedTo) },
  { title: 'Age (days)', key: 'age', align: 'end' as const, value: (j: JobRow) => ageDays(j) },
])
/** An open planned-maintenance job past its due date (Phase 4 D). */
const overdue = (j: JobRow) =>
  !!j.maintenance && OPEN_JOB_STATUSES.includes(j.status) && j.maintenance.dueDate < isoDate()
const rowProps = ({ item }: { item: JobRow }) => ({
  class:
    OPEN_JOB_STATUSES.includes(item.status) &&
    (item.priority === 'urgent' || item.outOfService || overdue(item))
      ? 'bg-red-lighten-5'
      : '',
})
const statusColor = (s: JobStatus) =>
  ({
    reported: 'orange',
    assigned: 'blue',
    in_progress: 'primary',
    waiting_for_parts: 'purple',
    completed: 'teal',
    closed: 'grey',
    cancelled: 'grey',
  })[s]

const exportRows = () => [
  [
    'No',
    'Item',
    'Location',
    'Reported',
    'Reported by',
    'Priority',
    'Out of service',
    'Status',
    'Assigned to',
    'Problem',
    'Work done',
    'Parts used',
    'Cost (LKR)',
    'Closed',
    'Age (days)',
  ],
  ...filtered.value.map((j) => [
    j.jobNo,
    j.itemLabel,
    j.locationName,
    fmtDateTime(j.createdAt.toDate()),
    j.createdBy.name,
    j.priority,
    j.outOfService ? 'Yes' : 'No',
    JOB_STATUS_LABELS[j.status],
    repairerLabel(j.assignedTo),
    j.problem,
    j.workDone,
    j.partsUsed,
    j.cost,
    j.closedAt ? fmtDateTime(j.closedAt.toDate()) : '',
    ageDays(j),
  ]),
]
</script>

<template>
  <div>
    <div class="d-flex flex-wrap align-center ga-2 mb-2">
      <v-btn-toggle v-model="show" mandatory density="compact" variant="outlined">
        <v-btn value="open">Open</v-btn>
        <v-btn value="all">All</v-btn>
      </v-btn-toggle>
      <v-text-field
        v-model="search"
        prepend-inner-icon="mdi-magnify"
        placeholder="Search"
        aria-label="Search jobs by number, item or problem"
        density="compact"
        hide-details
        style="min-width: 200px; max-width: 280px"
      />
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
        <template #prepend-item><SelectAll v-model="statusFilter" :items="statusItems" /></template>
      </v-select>
      <v-select
        v-if="!locationId"
        v-model="locationFilter"
        :items="locationItems"
        label="Location"
        multiple
        clearable
        density="compact"
        hide-details
        style="min-width: 150px; max-width: 240px"
      >
        <template #prepend-item
          ><SelectAll v-model="locationFilter" :items="locationItems"
        /></template>
      </v-select>
      <v-select
        v-if="auth.hasRole('admin', 'approver', 'location_manager')"
        v-model="assigneeFilter"
        :items="assigneeItems"
        label="Technician"
        multiple
        clearable
        density="compact"
        hide-details
        style="min-width: 150px; max-width: 240px"
      >
        <template #prepend-item
          ><SelectAll v-model="assigneeFilter" :items="assigneeItems"
        /></template>
      </v-select>
      <v-select
        v-model="priorityFilter"
        :items="priorityItems"
        label="Priority"
        multiple
        clearable
        density="compact"
        hide-details
        style="min-width: 130px; max-width: 200px"
      >
        <template #prepend-item
          ><SelectAll v-model="priorityFilter" :items="priorityItems"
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
      <ExportMenu name="jobs" :rows="exportRows" />
      <slot name="actions" />
    </div>
    <v-data-table
      :headers="headers"
      :items="filtered"
      :loading="loading"
      :row-props="rowProps"
      :sort-by="[{ key: 'createdAt', order: 'desc' }]"
      item-value="id"
      hover
      class="cursor-pointer"
      @click:row="(_: unknown, { item }: { item: JobRow }) => router.push(`/jobs/${item.id}`)"
    >
      <template #[`item.itemLabel`]="{ item }">
        {{ item.itemLabel }}
        <span v-if="item.quantity" class="text-medium-emphasis">× {{ item.quantity }}</span>
        <v-icon
          v-if="item.outOfService && item.status !== 'closed' && item.status !== 'cancelled'"
          color="error"
          size="small"
          icon="mdi-power-plug-off"
          title="Out of service"
        />
      </template>
      <template #[`item.createdAt`]="{ item }">{{ fmtDate(item.createdAt.toDate()) }}</template>
      <template #[`item.priority`]="{ item }">
        <v-chip v-if="overdue(item)" size="small" color="error" class="mr-1"
          >Maintenance overdue</v-chip
        >
        <v-chip
          v-else-if="item.maintenance"
          size="small"
          color="teal"
          variant="outlined"
          class="mr-1"
          >Maintenance</v-chip
        >
        <v-chip v-if="item.priority === 'urgent'" size="small" color="error">Urgent</v-chip>
        <span v-else class="text-capitalize">{{ item.priority }}</span>
      </template>
      <template #[`item.status`]="{ item }">
        <v-chip size="small" :color="statusColor(item.status)">{{
          JOB_STATUS_LABELS[item.status]
        }}</v-chip>
      </template>
      <template #no-data>No repair jobs.</template>
    </v-data-table>
  </div>
</template>
