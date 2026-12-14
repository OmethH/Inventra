import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth'
import { doc, onSnapshot, type Unsubscribe } from 'firebase/firestore'
import { auth, db } from '@/firebase'
import type { Actor, Role, UserProfile } from '@/shared/types'

export const useAuth = defineStore('auth', () => {
  const user = ref<User | null>(null)
  // Roles and locations live on users/{uid}; security rules read the same doc, so UI and server agree.
  const profile = ref<UserProfile | null>(null)
  let unsubProfile: Unsubscribe | null = null

  const ready = new Promise<void>((resolve) => {
    onAuthStateChanged(auth, (u) => {
      unsubProfile?.()
      user.value = u
      profile.value = null
      if (!u) return resolve()
      unsubProfile = onSnapshot(
        doc(db, 'users', u.uid),
        (snap) => {
          profile.value = snap.exists() ? (snap.data() as UserProfile) : null
          // An auth account without an active profile has no access: sign it out.
          if (!profile.value?.active) signOut(auth)
          resolve()
        },
        () => {
          signOut(auth)
          resolve()
        },
      )
    })
  })

  const roles = computed<Role[]>(() => profile.value?.roles ?? [])
  const locationIds = computed(() => profile.value?.locationIds ?? [])
  const hasRole = (...r: Role[]) => roles.value.some((x) => x === 'super_admin' || r.includes(x))
  const primaryRole = computed<Role | null>(() => roles.value[0] ?? null)
  const displayName = computed(() => profile.value?.name ?? user.value?.email ?? '')
  /** Who-did-it stamp for every write (CLAUDE.md rule 6). */
  const actor = (): Actor => ({
    id: user.value!.uid,
    name: profile.value!.name,
    role: primaryRole.value!,
  })

  return {
    user,
    profile,
    roles,
    locationIds,
    ready,
    hasRole,
    primaryRole,
    displayName,
    actor,
    login: (email: string, password: string) => signInWithEmailAndPassword(auth, email, password),
    logout: () => signOut(auth),
  }
})
