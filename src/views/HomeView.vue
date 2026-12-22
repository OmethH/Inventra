<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAuth } from '@/stores/auth'
import { useLocations } from '@/stores/locations'
import { useAssets } from '@/composables/useAssets'
import { useJobs } from '@/composables/useJobs'
import { useTransfers } from '@/composables/useTransfers'
import { useBills, useDisposals } from '@/composables/useApprovals'
import ActivityChart from '@/components/ActivityChart.vue'
import { ageDays, downtimeDays } from '@/services/jobs'
import { bucketCounts, countBy } from '@/services/reports'
import { fmtDate, fmtLKR, isoDate } from '@/shared/format'
import { JOB_STATUS_LABELS, OPEN_JOB_STATUSES } from '@/shared/types'

/** Role-aware dashboard: each block shows only what the user's role may read. */
const auth = useAuth()
const locations = useLocations()
const seesItems = computed(() => auth.hasRole('admin', 'approver', 'location_manager'))
const seesMoney = computed(() => auth.hasRole('admin', 'approver'))

const { rows: assets, loading } = useAssets(ref(undefined))
const { rows: jobs } = useJobs(ref({}))
const { rows: transfers } = useTransfers(ref(undefined))
const { rows: pendingBills } = useBills(computed(() => ({ pendingOnly: true })))
const { rows: pendingDisposals } = useDisposals(computed(() => ({ pendingOnly: true })))
const { rows: bills } = useBills(ref({}))

const today = isoDate()
const firstName = computed(() => auth.displayName.replace(/\.$/, ''))
const branches = computed(() => locations.list.filter((l) => l.active && l.type !== 'scrap'))
const live = computed(() => assets.value.filter((a) => !['scrapped', 'sold'].includes(a.status)))
const openJobs = computed(() => jobs.value.filter((j) => OPEN_JOB_STATUSES.includes(j.status)))
const myJobs = computed(() => openJobs.value.filter((j) => j.assigneeId === auth.user?.uid))
const monthTransfers = computed(() =>
  transfers.value.filter(
    (t) => t.date && isoDate(t.date.toDate()).slice(0, 7) === today.slice(0, 7),
  ),
)
const inTransit = computed(() => transfers.value.filter((t) => t.status === 'in_transit').length)
const pendingApprovals = computed(() => pendingBills.value.length + pendingDisposals.value.length)
const pendingAmount = computed(() => pendingBills.value.reduce((s, b) => s + b.amount, 0))

type Tile = {
  label: string
  value: number
  icon: string
  to: string
  note?: string
  chip?: { text: string; color: string }
}
const tiles = computed(() =>
  (
    [
      seesItems.value && {
        label: 'Equipment',
        value: live.value.length,
        icon: 'mdi-weight-lifter',
        to: '/equipment',
        note: `${branches.value.length} locations`,
      },
      seesItems.value && {
        label: 'Open repair jobs',
        value: openJobs.value.length,
        icon: 'mdi-wrench-outline',
        to: '/jobs',
        chip: {
          text: `${openJobs.value.filter((j) => j.outOfService).length} out of service`,
          color: openJobs.value.some((j) => j.outOfService) ? 'error' : 'success',
        },
      },
      auth.hasRole('technician') &&
        !seesItems.value && {
          label: 'My open jobs',
          value: myJobs.value.length,
          icon: 'mdi-wrench-outline',
          to: '/jobs',
        },
      seesItems.value && {
        label: 'Transfers this month',
        value: monthTransfers.value.length,
        icon: 'mdi-swap-horizontal',
        to: '/transfers',
        chip: inTransit.value
          ? { text: `${inTransit.value} in transit`, color: 'info' }
          : undefined,
      },
      seesMoney.value && {
        label: 'Waiting for approval',
        value: pendingApprovals.value,
        icon: 'mdi-check-decagram-outline',
        to: '/approvals',
        note: pendingAmount.value ? fmtLKR(pendingAmount.value) : 'Nothing waiting',
      },
    ] as (Tile | false)[]
  ).filter((t): t is Tile => !!t),
)

// Activity chart: transfers made and repair jobs reported, per day or per week.
const RANGES = [
  { title: '7 days', n: 7, days: 1 },
  { title: '4 weeks', n: 4, days: 7 },
  { title: '12 weeks', n: 12, days: 7 },
]
const range = ref(0)
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' })
const dayMonth = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
})
const chartGroups = computed(() => {
  const { n, days } = RANGES[range.value]!
  const tDates = transfers.value.filter((t) => t.date).map((t) => isoDate(t.date.toDate()))
  const jDates = jobs.value.filter((j) => j.createdAt).map((j) => isoDate(j.createdAt.toDate()))
  const a = bucketCounts(tDates, today, n, days)
  const b = bucketCounts(jDates, today, n, days)
  return a.map((g, i) => {
    const d = new Date(g.start + 'T00:00:00Z')
    return {
      label: days === 1 ? weekday.format(d) : n > 8 && i % 2 ? '' : dayMonth.format(d),
      title:
        days === 1 ? `${weekday.format(d)} ${dayMonth.format(d)}` : `Week of ${dayMonth.format(d)}`,
      a: g.count,
      b: b[i]!.count,
    }
  })
})

// Side lists.
const urgentJobs = computed(() =>
  [...openJobs.value]
    .sort(
      (x, y) =>
        Number(y.priority === 'urgent') - Number(x.priority === 'urgent') ||
        Number(y.outOfService) - Number(x.outOfService) ||
        ageDays(y) - ageDays(x),
    )
    .slice(0, 4),
)
const waiting = computed(() =>
  [
    ...pendingBills.value.map((b) => ({
      id: b.id,
      title: `${b.billNo} · ${b.supplierName}`,
      subtitle: `Bill · ${fmtLKR(b.amount)}`,
      icon: 'mdi-receipt-text-outline',
    })),
    ...pendingDisposals.value.map((d) => ({
      id: d.id,
      title: d.itemLabel,
      subtitle: `${d.outcome === 'sold' ? 'Sell' : 'Scrap'} · ${d.fromLocationName}`,
      icon: 'mdi-delete-outline',
    })),
  ].slice(0, 4),
)
const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
function ago(d: Date) {
  const m = Math.round((d.getTime() - Date.now()) / 60_000)
  if (Math.abs(m) < 60) return rtf.format(m, 'minute')
  const h = Math.round(m / 60)
  if (Math.abs(h) < 24) return rtf.format(h, 'hour')
  const days = Math.round(h / 24)
  return Math.abs(days) < 7 ? rtf.format(days, 'day') : fmtDate(d)
}
const recent = computed(() =>
  [...transfers.value]
    .filter((t) => t.date)
    .sort((x, y) => y.date.toDate().getTime() - x.date.toDate().getTime())
    .slice(0, 5),
)

// Breakdowns.
const byLocation = computed(() => countBy(live.value, (a) => a.locationName))
const byLocationTop = computed(() => byLocation.value.slice(0, 6))
const locationTo = (name: string) => {
  const l = locations.list.find((x) => x.name === name)
  return l ? `/locations/${l.id}` : '/locations'
}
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
type Block = {
  title: string
  rows: { label: string; n: number; to?: string }[]
  fmt: (n: number) => string
}
const blocks = computed(() =>
  (
    [
      seesItems.value && { title: 'Equipment by type', rows: byType.value, fmt: String },
      seesItems.value && { title: 'Open jobs by status', rows: jobsByStatus.value, fmt: String },
      seesItems.value && { title: 'Open jobs by age', rows: jobsByAge.value, fmt: String },
      seesItems.value && { title: 'Most downtime (days)', rows: topDowntime.value, fmt: String },
      seesMoney.value && {
        title: `Spend by supplier, ${today.slice(0, 4)}`,
        rows: spendThisYear.value,
        fmt: fmtLKR,
      },
    ] as (Block | false)[]
  ).filter((b): b is Block => !!b),
)
const max = (rows: { n: number }[]) => Math.max(1, ...rows.map((r) => r.n))
const total = computed(() => Math.max(1, live.value.length))
</script>

<template>
  <v-container fluid class="home">
    <div class="page-head">
      <div class="mr-auto">
        <h1 class="text-h4 font-weight-bold" style="letter-spacing: -0.02em">Overview</h1>
        <div class="text-body-2 text-medium-emphasis mt-1">
          Welcome back, {{ firstName }}.
          <template v-if="seesItems">
            Equipment, movements and repairs across {{ branches.length }} locations.
          </template>
        </div>
      </div>
      <v-btn v-if="seesMoney" variant="tonal" prepend-icon="mdi-chart-box-outline" to="/reports">
        Reports
      </v-btn>
      <v-btn v-if="seesItems" color="primary" prepend-icon="mdi-qrcode-scan" to="/scan">
        Scan label
      </v-btn>
    </div>

    <v-row density="compact">
      <v-col v-for="t in tiles" :key="t.label" cols="6" lg="3">
        <v-card :to="t.to" class="pa-4 pa-sm-5 h-100 tile">
          <div class="d-flex align-start">
            <span class="text-body-2 text-medium-emphasis mr-auto">{{ t.label }}</span>
            <v-icon :icon="t.icon" size="20" class="text-medium-emphasis" />
          </div>
          <div class="d-flex flex-wrap align-end ga-2 mt-2">
            <span class="tile-value mr-auto">{{
              loading && seesItems ? '…' : t.value.toLocaleString('en-LK')
            }}</span>
            <v-chip
              v-if="t.chip"
              :color="t.chip.color"
              size="x-small"
              variant="tonal"
              label
              class="mb-1"
            >
              {{ t.chip.text }}
            </v-chip>
            <span v-else-if="t.note" class="text-caption text-medium-emphasis mb-1">
              {{ t.note }}
            </span>
          </div>
        </v-card>
      </v-col>
    </v-row>

    <v-row v-if="seesItems || seesMoney" class="mt-1">
      <v-col cols="12" lg="8" class="d-flex flex-column ga-4">
        <v-card v-if="seesItems" class="pa-4 pa-sm-6">
          <div class="d-flex flex-wrap align-start ga-2 mb-4">
            <div class="mr-auto">
              <div class="text-h6 font-weight-bold">Activity</div>
              <div class="text-body-2 text-medium-emphasis">
                Transfers made and repair jobs reported
              </div>
            </div>
            <v-btn-toggle
              v-model="range"
              mandatory
              density="compact"
              variant="outlined"
              divided
              rounded="lg"
              color="primary"
            >
              <v-btn v-for="(r, i) in RANGES" :key="r.title" :value="i" size="small">
                {{ r.title }}
              </v-btn>
            </v-btn-toggle>
          </div>
          <ActivityChart :groups="chartGroups" :names="['Transfers', 'Repair jobs']" />
        </v-card>

        <v-card v-if="seesItems" class="pa-4 pa-sm-6">
          <div class="d-flex align-center mb-4">
            <div class="text-h6 font-weight-bold mr-auto">Equipment by location</div>
            <v-btn
              variant="text"
              color="primary"
              size="small"
              append-icon="mdi-arrow-right"
              to="/locations"
            >
              All locations
            </v-btn>
          </div>
          <div v-if="!byLocationTop.length" class="text-medium-emphasis">Nothing yet.</div>
          <v-row density="compact">
            <v-col v-for="r in byLocationTop" :key="r.label" cols="12" sm="6">
              <v-card :to="locationTo(r.label)" class="pa-4 inner">
                <div class="d-flex text-body-2 mb-2">
                  <span class="font-weight-medium mr-auto text-truncate">{{ r.label }}</span>
                  <span class="font-weight-bold">{{ r.n }}</span>
                </div>
                <v-progress-linear
                  :model-value="(r.n / max(byLocationTop)) * 100"
                  color="primary"
                  bg-color="on-surface"
                  bg-opacity="0.1"
                  height="6"
                  rounded
                  :aria-label="`${r.label}: ${r.n} machines`"
                />
                <div class="text-caption text-medium-emphasis mt-2">
                  {{ Math.round((r.n / total) * 100) }}% of all equipment
                </div>
              </v-card>
            </v-col>
          </v-row>
        </v-card>
      </v-col>

      <v-col cols="12" lg="4" class="d-flex flex-column ga-4">
        <v-card v-if="seesMoney" class="pa-4 pa-sm-5">
          <div class="d-flex align-center mb-3">
            <div class="text-h6 font-weight-bold mr-auto">Waiting for approval</div>
            <v-btn variant="text" color="primary" size="small" to="/approvals">View all</v-btn>
          </div>
          <div v-if="!waiting.length" class="text-body-2 text-medium-emphasis">
            Nothing waiting for a decision.
          </div>
          <v-card v-for="w in waiting" :key="w.id" class="inner pa-3 mb-2 d-flex align-center ga-3">
            <v-icon :icon="w.icon" class="text-medium-emphasis" />
            <div class="mr-auto" style="min-width: 0">
              <div class="text-body-2 font-weight-medium text-truncate">{{ w.title }}</div>
              <div class="text-caption text-medium-emphasis">{{ w.subtitle }}</div>
            </div>
            <v-btn v-if="auth.hasRole('approver')" color="primary" size="small" to="/approvals">
              Review
            </v-btn>
          </v-card>
        </v-card>

        <v-card v-if="seesItems" class="pa-4 pa-sm-5">
          <div class="d-flex align-center mb-3">
            <div class="text-h6 font-weight-bold mr-auto">Open repair jobs</div>
            <v-btn variant="text" color="primary" size="small" to="/jobs">View all</v-btn>
          </div>
          <div v-if="!urgentJobs.length" class="text-body-2 text-medium-emphasis">
            No open repair jobs.
          </div>
          <v-card v-for="j in urgentJobs" :key="j.id" :to="`/jobs/${j.id}`" class="inner pa-3 mb-2">
            <div class="d-flex align-center ga-2">
              <span class="text-body-2 font-weight-medium text-truncate mr-auto">
                {{ j.itemLabel }}
              </span>
              <v-chip v-if="j.priority === 'urgent'" color="error" size="x-small" label>
                <v-icon start icon="mdi-alert" />Urgent
              </v-chip>
            </div>
            <div class="text-caption text-medium-emphasis">
              {{ j.jobNo }} · {{ j.locationName }} · {{ JOB_STATUS_LABELS[j.status] }} ·
              {{ ageDays(j) }} days
              <span v-if="j.outOfService" class="text-error"> · out of service</span>
            </div>
          </v-card>
        </v-card>

        <v-card v-if="seesItems" class="pa-4 pa-sm-5">
          <div class="d-flex align-center mb-3">
            <div class="text-h6 font-weight-bold mr-auto">Recent transfers</div>
            <v-btn variant="text" color="primary" size="small" to="/transfers">View all</v-btn>
          </div>
          <div v-if="!recent.length" class="text-body-2 text-medium-emphasis">
            No transfers yet.
          </div>
          <router-link
            v-for="t in recent"
            :key="t.id"
            :to="`/transfers?open=${t.id}`"
            class="d-flex ga-3 py-2 text-decoration-none text-high-emphasis"
          >
            <v-icon
              :icon="
                t.status === 'in_transit' ? 'mdi-truck-fast-outline' : 'mdi-check-circle-outline'
              "
              :color="t.status === 'in_transit' ? 'info' : 'success'"
              size="20"
              class="mt-1"
            />
            <div style="min-width: 0">
              <div class="text-body-2">
                {{ t.transferNo }}: {{ t.fromLocationName }} → {{ t.toLocationName }}
              </div>
              <div class="text-caption text-medium-emphasis">
                {{ t.totalQty }} {{ t.totalQty === 1 ? 'item' : 'items' }} ·
                {{ ago(t.date.toDate()) }}
                <template v-if="t.status === 'in_transit'"> · in transit</template>
              </div>
            </div>
          </router-link>
        </v-card>
      </v-col>
    </v-row>

    <v-row v-if="blocks.length" class="mt-1">
      <v-col v-for="block in blocks" :key="block.title" cols="12" md="6" xl="4">
        <v-card class="pa-4 pa-sm-5 h-100">
          <div class="text-subtitle-1 font-weight-bold mb-3">{{ block.title }}</div>
          <div v-if="!block.rows.length" class="text-body-2 text-medium-emphasis">Nothing yet.</div>
          <component
            :is="r.to ? 'router-link' : 'div'"
            v-for="r in block.rows.slice(0, 8)"
            :key="r.label"
            :to="r.to"
            class="d-block mb-3 text-decoration-none text-high-emphasis"
          >
            <div class="d-flex text-body-2 mb-1">
              <span class="mr-auto text-truncate">{{ r.label }}</span>
              <span class="font-weight-medium">{{ block.fmt(r.n) }}</span>
            </div>
            <v-progress-linear
              :model-value="(r.n / max(block.rows)) * 100"
              color="primary"
              bg-color="on-surface"
              bg-opacity="0.1"
              height="6"
              rounded
              :aria-label="`${r.label}: ${block.fmt(r.n)}`"
            />
          </component>
        </v-card>
      </v-col>
    </v-row>

    <v-card v-if="myJobs.length" class="pa-4 pa-sm-5 mt-4">
      <div class="text-h6 font-weight-bold mb-2">My open jobs</div>
      <v-list bg-color="transparent">
        <v-list-item
          v-for="j in myJobs"
          :key="j.id"
          :to="`/jobs/${j.id}`"
          :title="`${j.jobNo} · ${j.itemLabel}`"
          :subtitle="`${j.locationName} · ${JOB_STATUS_LABELS[j.status]}`"
          rounded="lg"
        />
      </v-list>
    </v-card>
  </v-container>
</template>

<style scoped>
.home {
  max-width: 1440px;
}
.tile-value {
  font-size: 2rem;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.02em;
}
@media (max-width: 599.98px) {
  .tile-value {
    font-size: 1.6rem;
  }
}
.inner {
  background: rgb(var(--v-theme-background)) !important;
}
</style>
