<script setup lang="ts">
import { useSaved } from '@/composables/useSaved'
import { computed, ref } from 'vue'
import { useAuth } from '@/stores/auth'
import { usePlans } from '@/composables/usePlans'
import { useAssets } from '@/composables/useAssets'
import { useJobs } from '@/composables/useJobs'
import PlanDialog from '@/components/PlanDialog.vue'
import ExportMenu from '@/components/ExportMenu.vue'
import { createDueJobs, nextDue, planAssets, type PlanRow } from '@/services/maintenance'
import { repairerLabel } from '@/services/jobs'
import { fmtDate, isoDate } from '@/shared/format'

const auth = useAuth()
const { rows: plans, loading } = usePlans()
const { rows: assets } = useAssets(ref(undefined))
const { rows: jobs } = useJobs(ref({}))
const dialog = ref(false)
const editing = ref<PlanRow | null>(null)
const busy = ref(false)
const message = ref('')
const error = ref('')
const showInactive = useSaved('showInactive', false)
const day = (iso: string) => fmtDate(new Date(iso + 'T12:00:00Z'))

const visiblePlans = computed(() => plans.value.filter((p) => showInactive.value || p.active))
/** Each active plan on each machine it covers, soonest first. */
const upcoming = computed(() => {
  const today = isoDate()
  return plans.value
    .filter((p) => p.active)
    .flatMap((p) =>
      planAssets(p, assets.value).map((a) => {
        const due = nextDue(
          p,
          jobs.value.filter((j) => j.assetId === a.id && j.maintenance?.planId === p.id),
        )
        return {
          key: `${p.id}_${a.id}`,
          task: p.task,
          asset: `${a.assetTag} ${a.name}`,
          assetId: a.id,
          location: a.locationName,
          due: due.date,
          open: due.open,
          overdue: due.date < today,
        }
      }),
    )
    .sort((a, b) => a.due.localeCompare(b.due))
})

function edit(p: PlanRow | null) {
  editing.value = p
  dialog.value = true
}
async function runNow() {
  error.value = ''
  message.value = ''
  busy.value = true
  try {
    const n = await createDueJobs(auth.actor())
    message.value = n ? `Created ${n} maintenance job${n === 1 ? '' : 's'}.` : 'Nothing is due.'
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
const planHeaders = [
  { title: 'Task', key: 'task' },
  { title: 'Applies to', key: 'scopeLabel' },
  { title: 'Every', key: 'every' },
  { title: 'Assigned to', key: 'assignee' },
  { title: 'Checklist', key: 'checklist' },
  { title: '', key: 'active' },
]
const upcomingHeaders = [
  { title: 'Due', key: 'due' },
  { title: 'Task', key: 'task' },
  { title: 'Machine', key: 'asset' },
  { title: 'Location', key: 'location' },
  { title: '', key: 'open' },
]
const exportRows = () => [
  ['Due', 'Task', 'Machine', 'Location', 'Status'],
  ...upcoming.value.map((u) => [
    u.due,
    u.task,
    u.asset,
    u.location,
    u.open ? 'Job open' : u.overdue ? 'Overdue' : '',
  ]),
]
</script>

<template>
  <v-container fluid>
    <div class="page-head">
      <h1 class="text-h5">Preventive maintenance</h1>
      <v-btn prepend-icon="mdi-calendar-check" :loading="busy" @click="runNow"
        >Create due jobs now</v-btn
      >
      <v-btn color="primary" prepend-icon="mdi-plus" @click="edit(null)">New plan</v-btn>
    </div>
    <p class="text-medium-emphasis mb-4">
      Due jobs are also created automatically once a day, the first time an admin opens the app.
    </p>
    <v-alert v-if="message" type="success" density="compact" class="mb-4">{{ message }}</v-alert>
    <v-alert v-if="error" v-reveal type="error" density="compact" class="mb-4">{{ error }}</v-alert>

    <v-card variant="outlined" title="Plans" class="mb-6">
      <template #append>
        <v-switch
          v-model="showInactive"
          label="Show inactive"
          density="compact"
          hide-details
          color="primary"
        />
      </template>
      <v-data-table
        :headers="planHeaders"
        :items="visiblePlans"
        :loading="loading"
        item-value="id"
        hover
        class="cursor-pointer"
        @click:row="(_: unknown, r: { item: PlanRow }) => edit(r.item)"
      >
        <template #[`item.every`]="{ item }">{{ item.every }} {{ item.unit }}</template>
        <template #[`item.assignee`]="{ item }">{{ repairerLabel(item.assignee) || '—' }}</template>
        <template #[`item.checklist`]="{ item }">{{ item.checklist.length }} items</template>
        <template #[`item.active`]="{ item }">
          <v-chip v-if="!item.active" size="small">Inactive</v-chip>
        </template>
        <template #no-data>No plans yet. Add one with “New plan”.</template>
      </v-data-table>
    </v-card>

    <v-card variant="outlined" title="Upcoming">
      <template #append><ExportMenu name="maintenance-due" :rows="exportRows" /></template>
      <v-data-table
        :headers="upcomingHeaders"
        :items="upcoming"
        item-value="key"
        :row-props="
          ({ item }: { item: { overdue: boolean; open: boolean } }) => ({
            class: item.overdue && !item.open ? 'bg-red-lighten-5' : '',
          })
        "
      >
        <template #[`item.due`]="{ item }">{{ day(item.due) }}</template>
        <template #[`item.asset`]="{ item }">
          <router-link :to="`/equipment/${item.assetId}`">{{ item.asset }}</router-link>
        </template>
        <template #[`item.open`]="{ item }">
          <v-chip v-if="item.open" size="small" color="blue">Job open</v-chip>
          <v-chip v-else-if="item.overdue" size="small" color="error">Overdue</v-chip>
        </template>
        <template #no-data>Nothing scheduled.</template>
      </v-data-table>
    </v-card>

    <PlanDialog v-model="dialog" :plan="editing" />
  </v-container>
</template>
