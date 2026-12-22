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
  // Back returns to where you were; a new page starts at the top.
  scrollBehavior: (_to, _from, saved) => saved ?? { top: 0 },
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
      path: '/settings/general',
      component: () => import('@/views/GeneralSettingsView.vue'),
      meta: { roles: ['super_admin'] },
    },
    {
      path: '/settings/errors',
      component: () => import('@/views/ErrorsView.vue'),
      meta: { roles: ['super_admin'] },
    },
    {
      path: '/settings/notifications',
      component: () => import('@/views/NotificationSettingsView.vue'),
      meta: { roles: ['super_admin'] },
    },
    {
      path: '/labels',
      component: () => import('@/views/LabelsView.vue'),
      meta: { roles: ['admin'] },
    },
    {
      path: '/scan',
      component: () => import('@/views/ScanView.vue'),
      meta: { roles: ['admin', 'approver', 'location_manager'] },
    },
    {
      path: '/stock-checks',
      component: () => import('@/views/StockChecksView.vue'),
      meta: { roles: ['admin', 'approver', 'location_manager'] },
    },
    {
      path: '/stock-checks/:id',
      component: () => import('@/views/StockCheckDetailView.vue'),
      props: true,
      meta: { roles: ['admin', 'approver', 'location_manager'] },
    },
    {
      path: '/maintenance',
      component: () => import('@/views/MaintenanceView.vue'),
      meta: { roles: ['admin'] },
    },
    {
      path: '/suppliers',
      component: () => import('@/views/SuppliersView.vue'),
      meta: { roles: ['admin', 'approver'] },
    },
    {
      path: '/suppliers/:id',
      component: () => import('@/views/SupplierDetailView.vue'),
      props: true,
      meta: { roles: ['admin', 'approver'] },
    },
    {
      path: '/bills',
      component: () => import('@/views/BillsView.vue'),
      meta: { roles: ['admin', 'approver'] },
    },
    {
      path: '/bills/:id',
      component: () => import('@/views/BillDetailView.vue'),
      props: true,
      meta: { roles: ['admin', 'approver'] },
    },
    {
      path: '/approvals',
      component: () => import('@/views/ApprovalsView.vue'),
      meta: { roles: ['admin', 'approver'] },
    },
    {
      path: '/reports',
      component: () => import('@/views/ReportsView.vue'),
      meta: { roles: ['admin', 'approver'] },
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

// After a deploy, a tab opened on the previous version asks for page files that no longer exist.
// Load the new version instead, once per page (the flag stops a reload loop if the error persists).
router.onError((err, to) => {
  const stale =
    /dynamically imported module|Importing a module script failed|error loading dynamically/i
  if (!stale.test(String(err?.message)) || sessionStorage.getItem('reloaded-for') === to.fullPath)
    return
  sessionStorage.setItem('reloaded-for', to.fullPath)
  window.location.assign(to.fullPath)
})
router.afterEach(() => sessionStorage.removeItem('reloaded-for'))
