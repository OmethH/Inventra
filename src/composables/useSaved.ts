import { ref, watch, type Ref } from 'vue'
import { useRoute } from 'vue-router'

const PREFIX = 'filter:'

/**
 * A list filter that survives leaving the page and coming back. Kept per browser tab and per page
 * address (so /equipment and a location's Equipment tab keep their own), cleared on sign-out.
 */
export function useSaved<T>(name: string, initial: T): Ref<T> {
  const key = `${PREFIX}${useRoute().path}:${name}`
  let value = initial
  try {
    const stored = sessionStorage.getItem(key)
    if (stored !== null) value = JSON.parse(stored) as T
  } catch {
    // unreadable entry: start from the default
  }
  const r = ref(value) as Ref<T>
  watch(r, (v) => sessionStorage.setItem(key, JSON.stringify(v)), { deep: true })
  return r
}

export function clearSaved() {
  for (const k of Object.keys(sessionStorage))
    if (k.startsWith(PREFIX)) sessionStorage.removeItem(k)
}
