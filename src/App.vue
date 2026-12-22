<script setup lang="ts">
import { useBills, useDisposals } from '@/composables/useApprovals'
import NotificationBell from '@/components/NotificationBell.vue'
import ChangePasswordDialog from '@/components/ChangePasswordDialog.vue'
import { computed, ref, watch } from 'vue'
import { createDueJobsDaily } from '@/services/maintenance'
import { useRoute, useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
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
const { mobile } = useDisplay()
const drawer = ref<boolean | null>(null) // null = Vuetify decides by screen size

// Each phase step adds its pages here.
const nav: { title: string; icon: string; to: string; roles?: Role[] }[] = [
  { title: 'Home', icon: 'mdi-home', to: '/' },
  {
    title: 'Equipment',
    icon: 'mdi-weight-lifter',
    to: '/equipment',
    roles: ['admin', 'approver', 'location_manager'],
  },
  {
    title: 'Stock',
    icon: 'mdi-dumbbell',
    to: '/stock',
    roles: ['admin', 'approver', 'location_manager'],
  },
  {
    title: 'Transfers',
    icon: 'mdi-swap-horizontal',
    to: '/transfers',
    roles: ['admin', 'approver', 'location_manager'],
  },
  {
    title: 'Locations',
    icon: 'mdi-map-marker',
    to: '/locations',
    roles: ['admin', 'approver', 'location_manager'],
  },
  {
    title: 'Repair jobs',
    icon: 'mdi-wrench',
    to: '/jobs',
    roles: ['admin', 'approver', 'location_manager', 'technician'],
  },
  {
    title: 'Stock checks',
    icon: 'mdi-clipboard-check',
    to: '/stock-checks',
    roles: ['admin', 'approver', 'location_manager'],
  },
  {
    title: 'Scan label',
    icon: 'mdi-qrcode-scan',
    to: '/scan',
    roles: ['admin', 'approver', 'location_manager'],
  },
  { title: 'Maintenance', icon: 'mdi-calendar-check', to: '/maintenance', roles: ['admin'] },
  { title: 'Suppliers', icon: 'mdi-truck', to: '/suppliers', roles: ['admin', 'approver'] },
  { title: 'Bills', icon: 'mdi-receipt-text', to: '/bills', roles: ['admin', 'approver'] },
  {
    title: 'Approvals',
    icon: 'mdi-check-decagram',
    to: '/approvals',
    roles: ['admin', 'approver'],
  },
  { title: 'Reports', icon: 'mdi-chart-box', to: '/reports', roles: ['admin', 'approver'] },
  { title: 'Import', icon: 'mdi-file-upload', to: '/import', roles: ['admin'] },
  { title: 'Item types', icon: 'mdi-shape', to: '/settings/item-types', roles: ['admin'] },
  { title: 'Users', icon: 'mdi-account-multiple', to: '/users', roles: ['super_admin'] },
  {
    title: 'Notifications',
    icon: 'mdi-bell-cog',
    to: '/settings/notifications',
    roles: ['super_admin'],
  },
  { title: 'Settings', icon: 'mdi-cog', to: '/settings/general', roles: ['super_admin'] },
]
const visibleNav = computed(() => nav.filter((n) => !n.roles || auth.hasRole(...n.roles)))
const roleLabel = computed(() => (auth.primaryRole ? ROLE_LABELS[auth.primaryRole] : ''))

// Approvals badge: what is waiting for a decision.
const { rows: pendingBills } = useBills(computed(() => ({ pendingOnly: true })))
const { rows: pendingDisposals } = useDisposals(computed(() => ({ pendingOnly: true })))
const pendingApprovals = computed(() =>
  auth.hasRole('admin', 'approver') ? pendingBills.value.length + pendingDisposals.value.length : 0,
)

async function logout() {
  await auth.logout()
  router.push('/login')
}
</script>

<template>
  <v-app>
    <template v-if="!route.meta.public">
      <v-navigation-drawer v-model="drawer" :temporary="mobile">
        <v-list-item title="Inventra" subtitle="Power World" class="py-4" />
        <v-divider />
        <v-list nav density="compact">
          <v-list-item
            v-for="n in visibleNav"
            :key="n.to"
            :to="n.to"
            :prepend-icon="n.icon"
            :title="n.title"
            :exact="n.to === '/'"
          >
            <template v-if="n.to === '/approvals' && pendingApprovals" #append>
              <v-badge :content="pendingApprovals" color="error" inline />
            </template>
          </v-list-item>
        </v-list>
      </v-navigation-drawer>
      <v-app-bar color="primary" density="comfortable">
        <v-app-bar-nav-icon @click="drawer = !drawer" />
        <v-app-bar-title>Inventra</v-app-bar-title>
        <div class="text-right mr-2 text-body-2" style="line-height: 1.2">
          <div>{{ auth.displayName }}</div>
          <div class="text-caption">{{ roleLabel }}</div>
        </div>
        <NotificationBell />
        <ChangePasswordDialog />
        <v-btn icon="mdi-logout" title="Sign out" @click="logout" />
      </v-app-bar>
    </template>
    <v-main>
      <router-view />
    </v-main>
  </v-app>
</template>
