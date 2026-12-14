import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth'
import { doc, onSnapshot, type Unsubscribe } from 'firebase/firestore'
import { auth, db } from '@/firebase'
import type { Role, UserProfile } from '@shared/types'

export const useAuth = defineStore('auth', () => {
  const user = ref<User | null>(null)
  const profile = ref<UserProfile | null>(null)
  // Roles/locations come from custom claims: those are what the server rules see.
  const roles = ref<Role[]>([])
  const locationIds = ref<string[]>([])
  let unsubProfile: Unsubscribe | null = null

  const ready = new Promise<void>((resolve) => {
    onAuthStateChanged(auth, async (u) => {
      unsubProfile?.()
      user.value = u
      profile.value = null
      roles.value = []
      locationIds.value = []
      if (u) {
        await loadClaims(false)
        // When an admin changes this user's roles the user doc changes too: refresh the token
        // so claims (and therefore rules) catch up without a re-login.
        unsubProfile = onSnapshot(doc(db, 'users', u.uid), async (snap) => {
          profile.value = (snap.data() as UserProfile) ?? null
          await loadClaims(true)
        })
      }
      resolve()
    })
  })

  async function loadClaims(force: boolean) {
    const t = await auth.currentUser?.getIdTokenResult(force)
    roles.value = (t?.claims.roles as Role[]) ?? []
    locationIds.value = (t?.claims.locationIds as string[]) ?? []
  }

  const hasRole = (...r: Role[]) => roles.value.some((x) => r.includes(x))
  const primaryRole = computed<Role | null>(() => roles.value[0] ?? null)
  const displayName = computed(() => profile.value?.name ?? user.value?.email ?? '')

  return {
    user,
    profile,
    roles,
    locationIds,
    ready,
    hasRole,
    primaryRole,
    displayName,
    login: (email: string, password: string) => signInWithEmailAndPassword(auth, email, password),
    logout: () => signOut(auth),
  }
})
