<script setup lang="ts">
import NotificationBell from '@/components/NotificationBell.vue'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import { useAuth } from '@/stores/auth'
import { ROLE_LABELS, type Role } from '@/shared/types'

const auth = useAuth()
const route = useRoute()
const router = useRouter()
const { mobile } = useDisplay()
const drawer = ref<boolean | null>(null) // null = Vuetify decides by screen size

// Each phase step adds its pages here.
const nav: { title: string; icon: string; to: string; roles?: Role[] }[] = [
  { title: 'Home', icon: 'mdi-home', to: '/' },
  {
    title: 'Equipment',
    icon: 'mdi-treadmill',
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
  { title: 'Import', icon: 'mdi-file-upload', to: '/import', roles: ['admin'] },
  { title: 'Item types', icon: 'mdi-shape', to: '/settings/item-types', roles: ['admin'] },
  { title: 'Users', icon: 'mdi-account-multiple', to: '/users', roles: ['super_admin'] },
  {
    title: 'Notifications',
    icon: 'mdi-bell-cog',
    to: '/settings/notifications',
    roles: ['super_admin'],
  },
]
const visibleNav = computed(() => nav.filter((n) => !n.roles || auth.hasRole(...n.roles)))
const roleLabel = computed(() => (auth.primaryRole ? ROLE_LABELS[auth.primaryRole] : ''))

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
          />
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
        <v-btn icon="mdi-logout" title="Sign out" @click="logout" />
      </v-app-bar>
    </template>
    <v-main>
      <router-view />
    </v-main>
  </v-app>
</template>
