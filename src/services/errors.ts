import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { auth, db } from '@/firebase'

/**
 * Error monitoring on the free plan: uncaught errors go to the `errors` collection (super_admin can
 * read them under Settings). Signed-in users only, at most 10 per page load, so a loop can't flood it.
 */
let sent = 0
export function reportError(e: unknown) {
  console.error(e)
  const u = auth.currentUser
  if (!u || sent >= 10) return
  sent++
  const err = e instanceof Error ? e : new Error(String(e))
  addDoc(collection(db, 'errors'), {
    message: err.message.slice(0, 500),
    stack: (err.stack ?? '').slice(0, 4000),
    url: location.pathname.slice(0, 300),
    userId: u.uid,
    userEmail: (u.email ?? '').slice(0, 200),
    userAgent: navigator.userAgent.slice(0, 300),
    version: import.meta.env.VITE_APP_VERSION || 'dev',
    createdAt: serverTimestamp(),
  }).catch(() => {}) // never let reporting itself throw
}

export function installErrorReporting(app: import('vue').App) {
  app.config.errorHandler = (e) => reportError(e)
  window.addEventListener('error', (ev) => reportError(ev.error ?? ev.message))
  window.addEventListener('unhandledrejection', (ev) => reportError(ev.reason))
}
