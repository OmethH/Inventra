<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue'
import { collection, onSnapshot, orderBy, query, type Unsubscribe } from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'
import { addPhoto, deleteAssetPhoto, MAX_PHOTOS, type Photo } from '@/services/photos'
import { fmtDateTime } from '@/shared/format'

/** Photos of an asset, or of a repair job (parent="jobs": no delete, canAdd decided by the page). */
const props = withDefaults(
  defineProps<{ assetId: string; parent?: 'assets' | 'jobs'; canAdd?: boolean }>(),
  { parent: 'assets', canAdd: undefined },
)
const auth = useAuth()
const photos = ref<(Photo & { id: string })[]>([])
const busy = ref(false)
const error = ref('')
const viewing = ref<(Photo & { id: string }) | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const canEdit = computed(() => props.canAdd ?? auth.hasRole('admin'))
const canDelete = computed(() => props.parent === 'assets' && auth.hasRole('admin'))
let unsub: Unsubscribe | null = null

watch(
  () => props.assetId,
  (id) => {
    unsub?.()
    unsub = onSnapshot(
      query(collection(db, props.parent, id, 'photos'), orderBy('at')),
      (s) =>
        (photos.value = s.docs
          .map((d) => ({ id: d.id, ...(d.data() as Photo) }))
          .filter((p) => p.at)),
      () => (photos.value = []),
    )
  },
  { immediate: true },
)
onScopeDispose(() => unsub?.())

async function onPick(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = '' // allow picking the same file again
  if (!file) return
  busy.value = true
  error.value = ''
  try {
    await addPhoto(props.parent, props.assetId, file, auth.actor())
  } catch (err) {
    error.value = (err as Error).message
  } finally {
    busy.value = false
  }
}

async function remove(p: Photo & { id: string }) {
  if (!confirm('Delete this photo?')) return
  await deleteAssetPhoto(props.assetId, p.id).catch((err) => (error.value = (err as Error).message))
  viewing.value = null
}
</script>

<template>
  <v-card title="Photos" variant="outlined">
    <template v-if="canEdit" #append>
      <v-btn
        size="small"
        prepend-icon="mdi-camera"
        :loading="busy"
        :disabled="photos.length >= MAX_PHOTOS"
        :title="photos.length >= MAX_PHOTOS ? `At most ${MAX_PHOTOS} photos` : ''"
        @click="fileInput?.click()"
      >
        Add photo
      </v-btn>
      <input ref="fileInput" type="file" accept="image/*" hidden @change="onPick" />
    </template>
    <v-card-text>
      <div v-if="photos.length" class="d-flex flex-wrap ga-2">
        <v-img
          v-for="p in photos"
          :key="p.id"
          :src="p.data"
          width="120"
          height="90"
          cover
          class="rounded cursor-pointer"
          @click="viewing = p"
        />
      </div>
      <div v-else class="text-medium-emphasis">No photos.</div>
      <v-alert v-if="error" v-reveal type="error" density="compact" class="mt-2">{{
        error
      }}</v-alert>
    </v-card-text>

    <v-dialog :model-value="!!viewing" max-width="900" @update:model-value="viewing = null">
      <v-card v-if="viewing">
        <v-img :src="viewing.data" max-height="80vh" contain />
        <v-card-actions>
          <span class="text-caption text-medium-emphasis ml-2">
            Added by {{ viewing.by.name }}, {{ fmtDateTime(viewing.at.toDate()) }}
          </span>
          <v-spacer />
          <v-btn v-if="canDelete" color="error" prepend-icon="mdi-delete" @click="remove(viewing)"
            >Delete</v-btn
          >
          <v-btn @click="viewing = null">Close</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>
