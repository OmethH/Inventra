import { createRouter, createWebHistory } from 'vue-router'
import type { Role } from '@/shared/types'
import { useAuth } from '@/stores/auth'

declare module 'vue-router' {
  interface RouteMeta {
    public?: boolean
    roles?: Role[] // any of these; super_admin always passes
  }
}

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', component: () => import('@/views/LoginView.vue'), meta: { public: true } },
    { path: '/', component: () => import('@/views/HomeView.vue') },
    {
      path: '/users',
      component: () => import('@/views/UsersView.vue'),
      meta: { roles: ['super_admin'] },
    },
    {
      path: '/equipment',
      component: () => import('@/views/EquipmentView.vue'),
      meta: { roles: ['admin', 'approver', 'location_manager'] },
    },
    {
      path: '/equipment/:id',
      component: () => import('@/views/AssetDetailView.vue'),
      props: true,
      meta: { roles: ['admin', 'approver', 'location_manager'] },
    },
    {
      path: '/stock',
      component: () => import('@/views/StockView.vue'),
      meta: { roles: ['admin', 'approver', 'location_manager'] },
    },
    {
      path: '/stock/categories/:id',
      component: () => import('@/views/CategoryDetailView.vue'),
      props: true,
      meta: { roles: ['admin', 'approver', 'location_manager'] },
    },
    {
      path: '/transfers',
      component: () => import('@/views/TransfersView.vue'),
      meta: { roles: ['admin', 'approver', 'location_manager'] },
    },
    {
      path: '/locations',
      component: () => import('@/views/LocationsView.vue'),
      meta: { roles: ['admin', 'approver', 'location_manager'] },
    },
    {
      path: '/locations/:id',
      component: () => import('@/views/LocationDetailView.vue'),
      props: true,
      meta: { roles: ['admin', 'approver', 'location_manager'] },
    },
    {
      path: '/jobs',
      component: () => import('@/views/JobsView.vue'),
      meta: { roles: ['admin', 'approver', 'location_manager', 'technician'] },
    },
    {
      path: '/jobs/:id',
      component: () => import('@/views/JobDetailView.vue'),
      meta: { roles: ['admin', 'approver', 'location_manager', 'technician'] },
    },
    {
      path: '/settings/notifications',
      component: () => import('@/views/NotificationSettingsView.vue'),
      meta: { roles: ['super_admin'] },
    },
    {
      path: '/import',
      component: () => import('@/views/ImportView.vue'),
      meta: { roles: ['admin'] },
    },
    {
      path: '/settings/item-types',
      component: () => import('@/views/ItemTypesView.vue'),
      meta: { roles: ['admin'] },
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

router.beforeEach(async (to) => {
  const auth = useAuth()
  await auth.ready
  if (to.meta.public) return auth.user && to.path === '/login' ? '/' : true
  if (!auth.user) return { path: '/login', query: { next: to.fullPath } }
  if (to.meta.roles && !auth.hasRole(...to.meta.roles)) return '/'
  return true
})
