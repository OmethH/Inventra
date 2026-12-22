<script setup lang="ts">
import { useBills, useDisposals } from '@/composables/useApprovals'
import NotificationBell from '@/components/NotificationBell.vue'
import ChangePasswordDialog from '@/components/ChangePasswordDialog.vue'
import { computed, ref, watch } from 'vue'
import { createDueJobsDaily } from '@/services/maintenance'
import { useRoute, useRouter } from 'vue-router'
import { useDisplay, useTheme } from 'vuetify'
import { useAuth } from '@/stores/auth'
import { ROLE_LABELS, type Role } from '@/shared/types'

const auth = useAuth()
// Preventive maintenance (Phase 4 D): no scheduled server job, so the first admin visit each day
// creates the jobs that have come due.
watch(
  () => auth.user && auth.hasRole('admin'),
  (isAdmin) => {
    if (isAdmin) createDueJobsDaily(auth.actor()).catch((e) => console.warn('Maintenance jobs:', e))
  },
  { immediate: true },
)
const route = useRoute()
const router = useRouter()
const { mobile, xs } = useDisplay()
const theme = useTheme()
const drawer = ref<boolean | null>(null) // null = Vuetify decides by screen size

type NavItem = { title: string; icon: string; to: string; roles?: Role[] }
const ITEMS: Role[] = ['admin', 'approver', 'location_manager']
const MONEY: Role[] = ['admin', 'approver']
const groups: { title: string; items: NavItem[] }[] = [
  { title: '', items: [{ title: 'Overview', icon: 'mdi-view-dashboard-outline', to: '/' }] },
  {
    title: 'Inventory',
    items: [
      { title: 'Equipment', icon: 'mdi-weight-lifter', to: '/equipment', roles: ITEMS },
      { title: 'Stock', icon: 'mdi-dumbbell', to: '/stock', roles: ITEMS },
      { title: 'Transfers', icon: 'mdi-swap-horizontal', to: '/transfers', roles: ITEMS },
      { title: 'Locations', icon: 'mdi-map-marker-outline', to: '/locations', roles: ITEMS },
      {
        title: 'Stock checks',
        icon: 'mdi-clipboard-check-outline',
        to: '/stock-checks',
        roles: ITEMS,
      },
      { title: 'Scan label', icon: 'mdi-qrcode-scan', to: '/scan', roles: ITEMS },
    ],
  },
  {
    title: 'Repairs',
    items: [
      {
        title: 'Repair jobs',
        icon: 'mdi-wrench-outline',
        to: '/jobs',
        roles: [...ITEMS, 'technician'],
      },
      {
        title: 'Maintenance',
        icon: 'mdi-calendar-check-outline',
        to: '/maintenance',
        roles: ['admin'],
      },
    ],
  },
  {
    title: 'Finance',
    items: [
      { title: 'Approvals', icon: 'mdi-check-decagram-outline', to: '/approvals', roles: MONEY },
      { title: 'Bills', icon: 'mdi-receipt-text-outline', to: '/bills', roles: MONEY },
      { title: 'Suppliers', icon: 'mdi-truck-outline', to: '/suppliers', roles: MONEY },
      { title: 'Reports', icon: 'mdi-chart-box-outline', to: '/reports', roles: MONEY },
    ],
  },
  {
    title: 'Admin',
    items: [
      { title: 'Import', icon: 'mdi-file-upload-outline', to: '/import', roles: ['admin'] },
      {
        title: 'Item types',
        icon: 'mdi-shape-outline',
        to: '/settings/item-types',
        roles: ['admin'],
      },
      {
        title: 'Users',
        icon: 'mdi-account-multiple-outline',
        to: '/users',
        roles: ['super_admin'],
      },
      {
        title: 'Notifications',
        icon: 'mdi-bell-cog-outline',
        to: '/settings/notifications',
        roles: ['super_admin'],
      },
      {
        title: 'Settings',
        icon: 'mdi-cog-outline',
        to: '/settings/general',
        roles: ['super_admin'],
      },
    ],
  },
]
const can = (n: NavItem) => !n.roles || auth.hasRole(...n.roles)
const visibleGroups = computed(() =>
  groups.map((g) => ({ ...g, items: g.items.filter(can) })).filter((g) => g.items.length),
)
// Phones: the most used pages sit in a bottom bar; everything else is in the menu.
const BOTTOM = ['/', '/equipment', '/stock', '/transfers', '/jobs', '/scan']
const bottomNav = computed(() =>
  visibleGroups.value
    .flatMap((g) => g.items)
    .filter((n) => BOTTOM.includes(n.to))
    .slice(0, 4),
)
const seesItems = computed(() => auth.hasRole(...ITEMS))
const roleLabel = computed(() => (auth.primaryRole ? ROLE_LABELS[auth.primaryRole] : ''))
const initials = computed(() =>
  auth.displayName
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join(''),
)

// Approvals badge: what is waiting for a decision.
const { rows: pendingBills } = useBills(computed(() => ({ pendingOnly: true })))
const { rows: pendingDisposals } = useDisposals(computed(() => ({ pendingOnly: true })))
const pendingApprovals = computed(() =>
  auth.hasRole(...MONEY) ? pendingBills.value.length + pendingDisposals.value.length : 0,
)

const search = ref('')
function runSearch() {
  router.push({ path: '/equipment', query: search.value.trim() ? { q: search.value.trim() } : {} })
  search.value = ''
}

const dark = computed(() => theme.global.current.value.dark)
function toggleTheme() {
  const next = dark.value ? 'light' : 'dark'
  theme.change(next)
  localStorage.setItem('theme', next)
}

const password = ref<InstanceType<typeof ChangePasswordDialog> | null>(null)
async function logout() {
  await auth.logout()
  router.push('/login')
}
</script>

<template>
  <v-app>
    <div
      v-if="!route.meta.public && !auth.profile"
      class="d-flex align-center justify-center"
      style="min-height: 100dvh"
    >
      <v-progress-circular indeterminate color="primary" aria-label="Loading" />
    </div>
    <template v-if="!route.meta.public && auth.profile">
      <v-navigation-drawer v-model="drawer" :temporary="mobile" color="nav" width="264" border="0">
        <div class="d-flex align-center ga-3 px-5 pt-6 pb-4">
          <div class="brand-mark"><v-icon icon="mdi-dumbbell" size="22" /></div>
          <div>
            <div class="text-h6 font-weight-bold" style="line-height: 1.1">Inventra</div>
            <div class="text-caption text-medium-emphasis">Power World</div>
          </div>
        </div>
        <div class="px-4 pb-2">
          <v-btn
            v-if="auth.hasRole('admin')"
            block
            color="primary"
            size="large"
            prepend-icon="mdi-plus"
            to="/transfers?new=1"
          >
            New transfer
          </v-btn>
        </div>
        <v-list nav density="comfortable" color="primary" class="px-3">
          <template v-for="g in visibleGroups" :key="g.title">
            <v-list-subheader v-if="g.title" class="text-uppercase nav-heading">
              {{ g.title }}
            </v-list-subheader>
            <v-list-item
              v-for="n in g.items"
              :key="n.to"
              :to="n.to"
              :prepend-icon="n.icon"
              :title="n.title"
              :exact="n.to === '/'"
              rounded="lg"
              active-class="nav-active"
            >
              <template v-if="n.to === '/approvals' && pendingApprovals" #append>
                <v-badge :content="pendingApprovals" color="error" inline />
              </template>
            </v-list-item>
          </template>
        </v-list>
      </v-navigation-drawer>

      <v-app-bar flat color="background" class="app-bar" height="64">
        <v-app-bar-nav-icon v-if="mobile" aria-label="Open menu" @click="drawer = !drawer" />
        <div v-if="mobile" class="d-flex align-center ga-2 ml-1">
          <div class="brand-mark brand-mark--sm"><v-icon icon="mdi-dumbbell" size="18" /></div>
          <span class="font-weight-bold">Inventra</span>
        </div>
        <v-spacer />
        <v-text-field
          v-if="seesItems && !xs"
          v-model="search"
          prepend-inner-icon="mdi-magnify"
          placeholder="Search equipment: tag, name, serial…"
          variant="solo-filled"
          flat
          density="compact"
          hide-details
          single-line
          rounded="lg"
          class="top-search mr-2"
          aria-label="Search equipment"
          @keydown.enter="runSearch"
        />
        <v-btn
          v-else-if="seesItems"
          icon="mdi-magnify"
          title="Search equipment"
          aria-label="Search equipment"
          to="/equipment?focus=1"
        />
        <NotificationBell />
        <v-menu location="bottom end">
          <template #activator="{ props }">
            <v-btn
              v-bind="props"
              icon
              class="ml-1 mr-2"
              :aria-label="`Account menu: ${auth.displayName}`"
            >
              <v-avatar color="primary" size="36">
                <span class="text-body-2 font-weight-bold">{{ initials }}</span>
              </v-avatar>
            </v-btn>
          </template>
          <v-card min-width="240">
            <v-list density="comfortable">
              <v-list-item :title="auth.displayName" :subtitle="roleLabel">
                <template #prepend>
                  <v-avatar color="primary" size="36">
                    <span class="text-body-2 font-weight-bold">{{ initials }}</span>
                  </v-avatar>
                </template>
              </v-list-item>
              <v-divider class="my-1" />
              <v-list-item
                prepend-icon="mdi-key-variant"
                title="Change password"
                @click="password?.show()"
              />
              <v-list-item
                :prepend-icon="dark ? 'mdi-white-balance-sunny' : 'mdi-weather-night'"
                :title="dark ? 'Light mode' : 'Dark mode'"
                @click="toggleTheme"
              />
              <v-list-item prepend-icon="mdi-logout" title="Sign out" @click="logout" />
            </v-list>
          </v-card>
        </v-menu>
      </v-app-bar>

      <v-bottom-navigation v-if="mobile" grow color="primary" bg-color="nav" height="64">
        <v-btn v-for="n in bottomNav" :key="n.to" :to="n.to" :exact="n.to === '/'">
          <v-icon :icon="n.icon" />
          <span>{{ n.title }}</span>
        </v-btn>
        <v-btn aria-label="More pages" @click="drawer = true">
          <v-badge v-if="pendingApprovals" dot color="error"><v-icon icon="mdi-menu" /></v-badge>
          <v-icon v-else icon="mdi-menu" />
          <span>More</span>
        </v-btn>
      </v-bottom-navigation>
      <ChangePasswordDialog ref="password" />
    </template>
    <v-main>
      <router-view />
    </v-main>
  </v-app>
</template>

<style scoped>
.brand-mark {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
}
.brand-mark--sm {
  width: 30px;
  height: 30px;
  border-radius: 8px;
}
.nav-heading {
  font-size: 0.7rem;
  letter-spacing: 0.08em;
  margin-top: 8px;
}
.nav-active {
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary)) !important;
}
.app-bar {
  border-bottom: 1px solid rgba(var(--v-border-color), 0.1) !important;
}
.top-search {
  max-width: 380px;
}
</style>
