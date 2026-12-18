<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAuth } from '@/stores/auth'
import { useAssets } from '@/composables/useAssets'
import { useJobs } from '@/composables/useJobs'
import { useTransfers } from '@/composables/useTransfers'
import { useBills, useDisposals } from '@/composables/useApprovals'
import { ageDays, downtimeDays } from '@/services/jobs'
import { countBy } from '@/services/reports'
import { fmtLKR, isoDate } from '@/shared/format'
import { JOB_STATUS_LABELS, OPEN_JOB_STATUSES } from '@/shared/types'

/** Role-aware dashboard: each block shows only what the user's role may read. */
const auth = useAuth()
const seesItems = computed(() => auth.hasRole('admin', 'approver', 'location_manager'))
const seesMoney = computed(() => auth.hasRole('admin', 'approver'))

const { rows: assets } = useAssets(ref(undefined))
const { rows: jobs } = useJobs(ref({}))
const { rows: transfers } = useTransfers(ref(undefined))
const { rows: pendingBills } = useBills(computed(() => ({ pendingOnly: true })))
const { rows: pendingDisposals } = useDisposals(computed(() => ({ pendingOnly: true })))
const { rows: bills } = useBills(ref({}))

const today = isoDate()
const live = computed(() => assets.value.filter((a) => !['scrapped', 'sold'].includes(a.status)))
const openJobs = computed(() => jobs.value.filter((j) => OPEN_JOB_STATUSES.includes(j.status)))
const myJobs = computed(() => openJobs.value.filter((j) => j.assigneeId === auth.user?.uid))
const transfersThisMonth = computed(
  () =>
    transfers.value.filter((t) => isoDate(t.date.toDate()).slice(0, 7) === today.slice(0, 7))
      .length,
)
const pendingApprovals = computed(() => pendingBills.value.length + pendingDisposals.value.length)

const byLocation = computed(() => countBy(live.value, (a) => a.locationName))
const byType = computed(() => countBy(live.value, (a) => a.itemTypeName))
const jobsByStatus = computed(() =>
  OPEN_JOB_STATUSES.map((s) => ({
    label: JOB_STATUS_LABELS[s],
    n: openJobs.value.filter((j) => j.status === s).length,
  })).filter((r) => r.n),
)
const AGE_BUCKETS: [string, number, number][] = [
  ['0–2 days', 0, 2],
  ['3–7 days', 3, 7],
  ['8–30 days', 8, 30],
  ['Over 30 days', 31, Infinity],
]
const jobsByAge = computed(() =>
  AGE_BUCKETS.map(([label, lo, hi]) => ({
    label,
    n: openJobs.value.filter((j) => ageDays(j) >= lo && ageDays(j) <= hi).length,
  })),
)
const topDowntime = computed(() => {
  const per = new Map<string, { label: string; to: string; jobs: typeof jobs.value }>()
  for (const j of jobs.value) {
    if (!j.assetId) continue
    const r = per.get(j.assetId) ?? { label: j.itemLabel, to: `/equipment/${j.assetId}`, jobs: [] }
    r.jobs.push(j)
    per.set(j.assetId, r)
  }
  return [...per.values()]
    .map((r) => ({ label: r.label, to: r.to, n: downtimeDays(r.jobs) }))
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 5)
})
const spendThisYear = computed(() => {
  const m = new Map<string, { label: string; to: string; n: number }>()
  for (const b of bills.value) {
    if (b.status !== 'approved' || b.billDate.slice(0, 4) !== today.slice(0, 4)) continue
    const r = m.get(b.supplierId) ?? {
      label: b.supplierName,
      to: `/suppliers/${b.supplierId}`,
      n: 0,
    }
    r.n += b.amount
    m.set(b.supplierId, r)
  }
  return [...m.values()].sort((a, b) => b.n - a.n).slice(0, 5)
})

const tiles = computed(
  () =>
    [
      seesItems.value && { label: 'Equipment', value: live.value.length, to: '/equipment' },
      seesItems.value && { label: 'Open repair jobs', value: openJobs.value.length, to: '/jobs' },
      auth.hasRole('technician') &&
        !seesItems.value && { label: 'My open jobs', value: myJobs.value.length, to: '/jobs' },
      seesItems.value && {
        label: 'Transfers this month',
        value: transfersThisMonth.value,
        to: '/transfers',
      },
      seesMoney.value && {
        label: 'Waiting for approval',
        value: pendingApprovals.value,
        to: '/approvals',
      },
    ].filter(Boolean) as { label: string; value: number; to: string }[],
)
const max = (rows: { n: number }[]) => Math.max(1, ...rows.map((r) => r.n))
</script>

<template>
  <v-container fluid style="max-width: 1200px">
    <h1 class="text-h5 mb-4">Welcome, {{ auth.displayName }}</h1>

    <v-row density="compact">
      <v-col v-for="t in tiles" :key="t.label" cols="6" md="3">
        <v-card :to="t.to" variant="outlined" class="pa-4">
          <div class="text-body-2 text-medium-emphasis">{{ t.label }}</div>
          <div class="font-weight-medium" style="font-size: 2rem; line-height: 1.2">
            {{ t.value }}
          </div>
        </v-card>
      </v-col>
    </v-row>

    <v-row v-if="seesItems || seesMoney" class="mt-2">
      <template
        v-for="block in [
          seesItems && { title: 'Equipment by location', rows: byLocation, fmt: String },
          seesItems && { title: 'Equipment by type', rows: byType, fmt: String },
          seesItems && { title: 'Open jobs by status', rows: jobsByStatus, fmt: String },
          seesItems && { title: 'Open jobs by age', rows: jobsByAge, fmt: String },
          seesItems && {
            title: 'Most downtime (days out of service)',
            rows: topDowntime,
            fmt: String,
          },
          seesMoney && {
            title: `Spend by supplier, ${today.slice(0, 4)}`,
            rows: spendThisYear,
            fmt: fmtLKR,
          },
        ].filter((b) => !!b)"
        :key="block.title"
      >
        <v-col cols="12" md="6">
          <v-card variant="outlined" :title="block.title" class="h-100">
            <v-card-text>
              <div v-if="!block.rows.length" class="text-medium-emphasis">Nothing yet.</div>
              <component
                :is="'to' in r ? 'router-link' : 'div'"
                v-for="r in block.rows as { label: string; n: number; to?: string }[]"
                :key="r.label"
                :to="r.to"
                class="d-block mb-2 text-decoration-none text-high-emphasis"
              >
                <div class="d-flex text-body-2">
                  <span class="mr-auto">{{ r.label }}</span>
                  <span class="font-weight-medium">{{ block.fmt(r.n) }}</span>
                </div>
                <v-progress-linear
                  :model-value="(r.n / max(block.rows)) * 100"
                  color="primary"
                  height="6"
                  rounded
                  :aria-label="`${r.label}: ${block.fmt(r.n)}`"
                />
              </component>
            </v-card-text>
          </v-card>
        </v-col>
      </template>
    </v-row>

    <v-card v-if="myJobs.length" variant="outlined" title="My open jobs" class="mt-4">
      <v-list>
        <v-list-item
          v-for="j in myJobs"
          :key="j.id"
          :to="`/jobs/${j.id}`"
          :title="`${j.jobNo} · ${j.itemLabel}`"
          :subtitle="`${j.locationName} · ${JOB_STATUS_LABELS[j.status]}`"
        />
      </v-list>
    </v-card>
  </v-container>
</template>
