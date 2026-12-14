import { serverTimestamp } from 'firebase/firestore'
import type { Actor } from '@/shared/types'

/** Audit fields for a new document (CLAUDE.md rule 6). Rules check these match the caller. */
export const created = (by: Actor) => ({
  createdBy: by,
  createdAt: serverTimestamp(),
  updatedBy: by,
  updatedAt: serverTimestamp(),
})

export const updated = (by: Actor) => ({ updatedBy: by, updatedAt: serverTimestamp() })
