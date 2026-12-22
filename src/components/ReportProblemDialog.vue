<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '@/stores/auth'
import { useLocations } from '@/stores/locations'
import { useAssets, useStock } from '@/composables/useAssets'
import { reportJob } from '@/services/jobs'
import { addPhoto, MAX_PHOTOS } from '@/services/photos'
import type { JobPriority } from '@/shared/types'

/** Report a fault on a machine or on stock items. Built for phones: one column, camera input. */
const props = defineProps<{ locationId?: string; assetId?: string }>()
const open = defineModel<boolean>({ required: true })
const router = useRouter()
const auth = useAuth()
const locations = useLocations()

const locSel = ref('')
const kind = ref<'asset' | 'stock'>('asset')
const assetSel = ref('')
const stockSel = ref('')
const quantity = ref<number | null>(1)
const problem = ref('')
const priority = ref<JobPriority>('normal')
const outOfService = ref(false)
const files = ref<File[]>([])
const error = ref('')
const saving = ref(false)
const progress = ref('')

// '__none__' until a location is chosen, so nothing is loaded (and admins don't load everything).
const loc = computed(() => locSel.value || '__none__')
const { rows: assets } = useAssets(loc)
const { rows: stock } = useStock(loc)

const locationItems = computed(() =>
  locations.list
    .filter(
      (l) =>
        l.active &&
        l.type !== 'scrap' &&
        (auth.hasRole('admin') || auth.locationIds.includes(l.id)),
    )
    .map((l) => ({ title: l.name, value: l.id })),
)
const assetItems = computed(() =>
  assets.value
    .filter((a) => !['scrapped', 'sold'].includes(a.status))
    .sort((a, b) => a.assetTag.localeCompare(b.assetTag))
    .map((a) => ({ title: `${a.assetTag} ${a.name}`, value: a.id })),
)
const stockItems = computed(() =>
  stock.value
    .filter((s) => s.quantity > 0)
    .map((s) => ({
      title: `${s.itemTypeName} ${s.categoryName} (${s.quantity} here)`,
      value: s.id,
    })),
)
watch([locSel, assetSel, stockSel, quantity, problem], () => (error.value = ''))
const pickedStock = computed(() => stock.value.find((s) => s.id === stockSel.value))

watch(open, (o) => {
  if (!o) return
  error.value = ''
  progress.value = ''
  locSel.value =
    props.locationId ?? (locationItems.value.length === 1 ? locationItems.value[0].value : '')
  kind.value = 'asset'
  assetSel.value = props.assetId ?? ''
  stockSel.value = ''
  quantity.value = 1
  problem.value = ''
  priority.value = 'normal'
  outOfService.value = false
  files.value = []
})
watch(locSel, (l, old) => {
  if (old && l !== old) {
    assetSel.value = ''
    stockSel.value = ''
  }
})

async function save() {
  error.value = ''
  const l = locations.byId[locSel.value]
  const a = assets.value.find((x) => x.id === assetSel.value)
  const s = pickedStock.value
  if (files.value.length > MAX_PHOTOS) return (error.value = `At most ${MAX_PHOTOS} photos.`)
  if (kind.value === 'stock' && s && (quantity.value ?? 0) > s.quantity)
    return (error.value = `Only ${s.quantity} at this location.`)
  saving.value = true
  try {
    const by = auth.actor()
    const { id } = await reportJob(
      {
        location: { id: l?.id ?? '', name: l?.name ?? '' },
        itemTypeId: (kind.value === 'asset' ? a?.itemTypeId : s?.itemTypeId) ?? '',
        itemLabel:
          kind.value === 'asset'
            ? `${a?.assetTag} ${a?.name}`
            : `${s?.itemTypeName} ${s?.categoryName}`,
        asset: kind.value === 'asset' && a ? { id: a.id } : undefined,
        stock:
          kind.value === 'stock' && s
            ? { categoryId: s.categoryId, quantity: Number(quantity.value) }
            : undefined,
        problem: problem.value,
        priority: priority.value,
        outOfService: outOfService.value,
      },
      by,
    )
    for (const [i, f] of files.value.entries()) {
      progress.value = `Uploading photo ${i + 1} of ${files.value.length}…`
      await addPhoto('jobs', id, f, by)
    }
    open.value = false
    router.push(`/jobs/${id}`)
  } catch (e) {
    error.value =
      (e as { code?: string }).code === 'permission-denied'
        ? 'You do not have permission to report for this location.'
        : (e as Error).message
  } finally {
    saving.value = false
    progress.value = ''
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="560" :fullscreen="$vuetify.display.xs" scrollable>
    <v-card title="Report a problem">
      <v-card-text>
        <v-select
          v-model="locSel"
          :items="locationItems"
          label="Location"
          :disabled="!!locationId"
        />
        <v-btn-toggle
          v-model="kind"
          mandatory
          color="primary"
          density="comfortable"
          class="mb-4"
          :disabled="!!assetId"
        >
          <v-btn value="asset" prepend-icon="mdi-weight-lifter">Equipment</v-btn>
          <v-btn value="stock" prepend-icon="mdi-dumbbell">Stock item</v-btn>
        </v-btn-toggle>
        <v-autocomplete
          v-if="kind === 'asset'"
          v-model="assetSel"
          :items="assetItems"
          label="Which machine?"
          :disabled="!locSel || !!assetId"
          no-data-text="No equipment at this location"
        />
        <template v-else>
          <v-autocomplete
            v-model="stockSel"
            :items="stockItems"
            label="Which item?"
            :disabled="!locSel"
            no-data-text="No stock at this location"
          />
          <v-text-field
            v-model.number="quantity"
            label="How many are affected?"
            type="number"
            min="1"
            step="1"
            inputmode="numeric"
          />
        </template>
        <v-textarea
          v-model="problem"
          label="What is wrong?"
          rows="3"
          auto-grow
          counter="2000"
          placeholder="e.g. Belt slips when running above 8 km/h"
        />
        <div class="text-subtitle-2 mb-1">Priority</div>
        <v-btn-toggle v-model="priority" mandatory density="comfortable" class="mb-2">
          <v-btn value="low">Low</v-btn>
          <v-btn value="normal">Normal</v-btn>
          <v-btn value="urgent" color="error">Urgent</v-btn>
        </v-btn-toggle>
        <v-switch
          v-model="outOfService"
          color="error"
          label="Out of service (do not use until repaired)"
          hide-details
          class="mb-2"
        />
        <v-file-input
          v-model="files"
          label="Photos (optional)"
          accept="image/*"
          multiple
          chips
          prepend-icon="mdi-camera"
          :hint="`Up to ${MAX_PHOTOS}. They are compressed before upload.`"
          persistent-hint
        />
        <v-alert v-if="progress" type="info" density="compact" class="mt-2">{{ progress }}</v-alert>
        <v-alert v-if="error" v-reveal type="error" density="compact" class="mt-2">{{
          error
        }}</v-alert>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="open = false">Cancel</v-btn>
        <v-btn color="primary" variant="flat" :loading="saving" @click="save">Report</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
