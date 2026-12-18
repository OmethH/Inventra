import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { doc, onSnapshot, setDoc, serverTimestamp, type Unsubscribe } from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'
import type { Actor, GeneralSettings } from '@/shared/types'

export const DEFAULT_GENERAL: GeneralSettings = {
  twoStepTransfers: false,
  approversConfirmStockChecks: false,
  repairReplacePct: 50,
}

/** settings/general, live, with defaults for anything not yet saved. */
export const useSettings = defineStore('settings', () => {
  const auth = useAuth()
  const general = ref<GeneralSettings>({ ...DEFAULT_GENERAL })
  let unsub: Unsubscribe | null = null
  watch(
    () => auth.user?.uid,
    (uid) => {
      unsub?.()
      general.value = { ...DEFAULT_GENERAL }
      if (uid)
        unsub = onSnapshot(
          doc(db, 'settings', 'general'),
          (s) =>
            (general.value = { ...DEFAULT_GENERAL, ...(s.data() as Partial<GeneralSettings>) }),
          () => {},
        )
    },
    { immediate: true },
  )
  const save = (g: GeneralSettings, by: Actor) =>
    setDoc(doc(db, 'settings', 'general'), { ...g, updatedBy: by, updatedAt: serverTimestamp() })
  return { general, save }
})
