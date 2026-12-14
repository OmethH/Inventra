<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import { useAuth } from '@/stores/auth'
import type { Role } from '@shared/types'

const auth = useAuth()
const route = useRoute()
const router = useRouter()
const { mobile } = useDisplay()
const drawer = ref<boolean | null>(null) // null = Vuetify decides by screen size

// Each phase step adds its pages here.
const nav: { title: string; icon: string; to: string; roles?: Role[] }[] = [
  { title: 'Home', icon: 'mdi-home', to: '/' },
]
const visibleNav = computed(() =>
  nav.filter((n) => !n.roles || auth.hasRole('super_admin', ...n.roles)),
)
const roleLabel = computed(() => auth.primaryRole?.replace('_', ' ') ?? '')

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
          <div class="text-caption text-capitalize">{{ roleLabel }}</div>
        </div>
        <v-btn icon="mdi-logout" title="Sign out" @click="logout" />
      </v-app-bar>
    </template>
    <v-main>
      <router-view />
    </v-main>
  </v-app>
</template>
