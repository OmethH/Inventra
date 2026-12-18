import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

const env = import.meta.env
export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  appId: env.VITE_FIREBASE_APP_ID,
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || undefined,
}
if (!firebaseConfig.projectId)
  throw new Error('Firebase config missing: copy .env.example to .env.local and fill it in.')

export const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)
export const db = getFirestore(app)

// Usage logging: Google Analytics page views, only when a measurement id is configured.
if (firebaseConfig.measurementId)
  import('firebase/analytics').then(async (a) => (await a.isSupported()) && a.getAnalytics(app))
