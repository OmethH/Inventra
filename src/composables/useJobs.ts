import { onScopeDispose, ref, watch, type Ref } from 'vue'
import {
  collection,
  onSnapshot,
  query,
  where,
  type QueryConstraint,
  type Unsubscribe,
} from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'
import type { Job } from '@/shared/types'

export type JobRow = Job & { id: string }

/**
 * Live repair jobs the user may see, newest first, optionally for one location or asset.
 * Admins/approvers: all. Managers: their locations. Technicians: jobs assigned to them.
 * A user with both roles gets both queries, merged.
 */
export function useJobs(
  filter: Ref<{ locationId?: string; assetId?: string; supplierId?: string }>,
) {
  const auth = useAuth()
  const rows = ref<JobRow[]>([])
  const loading = ref(true)
  let unsubs: Unsubscribe[] = []

  watch(
    () =>
      [
        filter.value.locationId,
        filter.value.assetId,
        filter.value.supplierId,
        auth.user?.uid,
        auth.hasRole('admin', 'approver'),
        auth.roles.join(),
        auth.locationIds.join(),
      ] as const,
    ([loc, assetId, supplierId, uid, seesAll]) => {
      unsubs.forEach((u) => u())
      unsubs = []
      rows.value = []
      loading.value = true
      if (!uid) return
      const extra: QueryConstraint[] = [
        ...(assetId ? [where('assetId', '==', assetId)] : []),
        ...(supplierId ? [where('supplierId', '==', supplierId)] : []),
      ]
      const own = auth.locationIds.slice(0, 30)
      const queries: QueryConstraint[][] = []
      if (seesAll) queries.push(loc ? [where('locationId', '==', loc)] : [])
      else {
        if (auth.roles.includes('location_manager') && own.length)
          queries.push([
            loc
              ? where('locationId', '==', own.includes(loc) ? loc : '__none__')
              : where('locationId', 'in', own),
          ])
        if (auth.roles.includes('technician'))
          queries.push([
            where('assigneeId', '==', uid),
            ...(loc ? [where('locationId', '==', loc)] : []),
          ])
      }
      if (!queries.length) return (loading.value = false)
      const parts: JobRow[][] = queries.map(() => [])
      let pending = queries.length
      queries.forEach((c, i) => {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'jobs'), ...c, ...extra),
            (s) => {
              parts[i] = s.docs.map((d) => ({ id: d.id, ...(d.data() as Job) }))
              const byId = new Map(parts.flat().map((j) => [j.id, j]))
              rows.value = [...byId.values()]
                .filter((j) => j.createdAt)
                .sort((a, b) => b.createdAt.toDate().getTime() - a.createdAt.toDate().getTime())
              if (pending > 0) pending--
              loading.value = pending > 0
            },
            () => (loading.value = --pending > 0),
          ),
        )
      })
    },
    { immediate: true },
  )
  onScopeDispose(() => unsubs.forEach((u) => u()))
  return { rows, loading }
}
