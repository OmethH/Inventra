import { onScopeDispose, ref } from 'vue'
import { collection, onSnapshot } from 'firebase/firestore'
import { db } from '@/firebase'
import type { MaintenancePlan } from '@/shared/types'
import type { PlanRow } from '@/services/maintenance'

/** All maintenance plans, live (a small collection; any active user may read it). */
export function usePlans() {
  const rows = ref<PlanRow[]>([])
  const loading = ref(true)
  const unsub = onSnapshot(
    collection(db, 'maintenancePlans'),
    (s) => {
      rows.value = s.docs
        .map((d) => ({ id: d.id, ...(d.data() as MaintenancePlan) }))
        .sort((a, b) => a.task.localeCompare(b.task))
      loading.value = false
    },
    () => (loading.value = false),
  )
  onScopeDispose(unsub)
  return { rows, loading }
}
