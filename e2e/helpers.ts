import { readFileSync } from 'node:fs'
import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { signInWithEmailAndPassword } from 'firebase/auth'
import { setLogLevel } from 'firebase/firestore'
import { auth } from '@/firebase'
import type { Actor, Role } from '@/shared/types'

if (!import.meta.env.VITE_FIREBASE_PROJECT_ID?.includes('dev'))
  throw new Error('e2e runs against a dev project only')
setLogLevel('silent')

/** Admin SDK (bypasses rules) for fixtures and cleanup only. */
export function adminDb(): Firestore {
  if (!getApps().length)
    initializeApp({
      credential: cert(JSON.parse(readFileSync('.secrets/service-account.json', 'utf8'))),
    })
  return getFirestore()
}

/** Signs the app's own Firebase client in as a seeded demo user and returns their actor stamp. */
export async function signInAs(
  who: 'admin' | 'super' | 'manager' | 'approver' | 'tech',
): Promise<Actor> {
  const { user } = await signInWithEmailAndPassword(auth, `${who}@pw.test`, 'Passw0rd!')
  const p = (await adminDb().doc(`users/${user.uid}`).get()).data()!
  return { id: user.uid, name: p.name, role: p.roles[0] as Role }
}

const system = { id: 'e2e', name: 'E2E', role: 'super_admin' }
export const audit = () => ({
  createdBy: system,
  createdAt: new Date(),
  updatedBy: system,
  updatedAt: new Date(),
})

/** Deletes a doc and all docs in the given subcollections. */
export async function wipe(path: string, subs: string[] = []) {
  const db = adminDb()
  for (const s of subs)
    for (const d of (await db.collection(`${path}/${s}`).get()).docs) await d.ref.delete()
  await db.doc(path).delete()
}
