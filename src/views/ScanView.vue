<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { collection, getDocs, limit, query, where } from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'

/**
 * Scans an Inventra QR label with the camera (browsers with BarcodeDetector: Chrome/Edge on
 * Android and desktop), or finds a machine by its tag. On iPhone the built-in Camera app opens the
 * label's link directly, so this page mostly serves Android and typed tags.
 */
const router = useRouter()
const auth = useAuth()
const video = ref<HTMLVideoElement | null>(null)
const supported = 'BarcodeDetector' in window
const scanning = ref(false)
const error = ref('')
const tag = ref('')
let stream: MediaStream | null = null
let timer = 0

/** Our own asset links only: `/equipment/<id>` on this site. */
function assetPath(raw: string) {
  try {
    const u = new URL(raw, location.origin)
    if (u.origin !== location.origin) return null
    return /^\/equipment\/[A-Za-z0-9_-]+$/.test(u.pathname) ? u.pathname : null
  } catch {
    return null
  }
}

async function start() {
  error.value = ''
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
    video.value!.srcObject = stream
    await video.value!.play()
    scanning.value = true
    // BarcodeDetector is not in TypeScript's DOM types yet.
    const Detector = (
      window as unknown as {
        BarcodeDetector: new (o: object) => {
          detect(v: HTMLVideoElement): Promise<{ rawValue: string }[]>
        }
      }
    ).BarcodeDetector
    const detector = new Detector({ formats: ['qr_code'] })
    const tick = async () => {
      if (!scanning.value) return
      try {
        for (const c of await detector.detect(video.value!)) {
          const path = assetPath(c.rawValue)
          if (path) {
            stop()
            return router.push(`${path}?scan=1`)
          }
          error.value = 'That QR code is not an Inventra label.'
        }
      } catch {
        /* frame not ready */
      }
      timer = window.setTimeout(tick, 250)
    }
    tick()
  } catch {
    error.value = 'Camera not available. Allow camera access, or type the tag below.'
  }
}
function stop() {
  scanning.value = false
  clearTimeout(timer)
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
}
onMounted(() => supported && start())
onBeforeUnmount(stop)

async function find() {
  error.value = ''
  const t = tag.value.trim().toUpperCase()
  if (!t) return
  const own = auth.locationIds.slice(0, 30)
  const q = auth.hasRole('admin', 'approver')
    ? query(collection(db, 'assets'), where('assetTag', '==', t), limit(1))
    : query(
        collection(db, 'assets'),
        where('assetTag', '==', t),
        where('locationId', 'in', own.length ? own : ['__none__']),
        limit(1),
      )
  const s = await getDocs(q).catch(() => null)
  if (!s?.docs[0]) return (error.value = `No machine ${t} that you can see.`)
  router.push(`/equipment/${s.docs[0].id}?scan=1`)
}
</script>

<template>
  <v-container style="max-width: 560px">
    <h1 class="text-h5 mb-4">Scan a label</h1>
    <template v-if="supported">
      <video
        ref="video"
        playsinline
        muted
        class="w-100 rounded bg-black"
        style="aspect-ratio: 1; object-fit: cover"
      />
      <v-btn v-if="!scanning" block class="mt-2" prepend-icon="mdi-camera" @click="start"
        >Start camera</v-btn
      >
    </template>
    <v-alert v-else type="info" variant="tonal" class="mb-2">
      This browser cannot scan in the app. Point your phone’s Camera app at the label instead: it
      opens the machine here. Or type the tag.
    </v-alert>
    <v-alert v-if="error" v-reveal type="warning" density="compact" class="mt-2">{{
      error
    }}</v-alert>
    <form class="d-flex ga-2 mt-4" @submit.prevent="find">
      <v-text-field
        v-model="tag"
        label="Asset tag"
        placeholder="PW-TM-0001"
        hide-details
        autocapitalize="characters"
      />
      <v-btn type="submit" color="primary" height="56">Open</v-btn>
    </form>
  </v-container>
</template>
