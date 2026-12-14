import { deleteApp, initializeApp } from 'firebase/app'
import { createUserWithEmailAndPassword, getAuth } from 'firebase/auth'
import { arrayRemove, arrayUnion, doc, writeBatch } from 'firebase/firestore'
import { db, firebaseConfig } from '@/firebase'
import { created, updated } from '@/lib/audit'
import type { Actor, Role, UserProfile } from '@/shared/types'

export interface UserForm {
  name: string
  email: string
  designation: string
  phone: string
  roles: Role[]
  locationIds: string[]
  active: boolean
}

/** Which locations' managerIds must gain/lose this user. Only location managers are listed as managers. */
export function managerChanges(
  before: Pick<UserForm, 'roles' | 'locationIds'> | null,
  after: Pick<UserForm, 'roles' | 'locationIds'>,
) {
  const was = before?.roles.includes('location_manager') ? before.locationIds : []
  const now = after.roles.includes('location_manager') ? after.locationIds : []
  return {
    add: now.filter((id) => !was.includes(id)),
    remove: was.filter((id) => !now.includes(id)),
  }
}

function profileBatch(uid: string, form: UserForm, before: UserForm | null, by: Actor) {
  const batch = writeBatch(db)
  const ref = doc(db, 'users', uid)
  const data = { ...form, email: form.email.trim().toLowerCase(), name: form.name.trim() }
  if (before) batch.update(ref, { ...data, ...updated(by) })
  else batch.set(ref, { ...data, ...created(by) })
  const { add, remove } = managerChanges(before, form)
  for (const id of add)
    batch.update(doc(db, 'locations', id), { managerIds: arrayUnion(uid), ...updated(by) })
  for (const id of remove)
    batch.update(doc(db, 'locations', id), { managerIds: arrayRemove(uid), ...updated(by) })
  return batch
}

/**
 * Creates the Auth login through a throwaway secondary app, so the super_admin's own session is untouched,
 * then writes the profile. No backend means no Admin SDK.
 * ponytail: if the profile write fails after the login is created, the login is orphaned (no profile = no access)
 * and the email is taken. Fix by deleting the user in Firebase console > Authentication. Needs a backend to make atomic.
 */
export async function createUser(form: UserForm, password: string, by: Actor): Promise<string> {
  const secondary = initializeApp(firebaseConfig, `create-user-${Date.now()}`)
  try {
    const cred = await createUserWithEmailAndPassword(
      getAuth(secondary),
      form.email.trim(),
      password,
    )
    await profileBatch(cred.user.uid, form, null, by).commit()
    return cred.user.uid
  } finally {
    await deleteApp(secondary)
  }
}

export async function updateUser(uid: string, form: UserForm, before: UserProfile, by: Actor) {
  await profileBatch(uid, form, before, by).commit()
}
