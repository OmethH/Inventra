<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { addDoc, collection, doc, getDocs, query, updateDoc, where } from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'
import { useCatalog } from '@/stores/catalog'
import { useAssets } from '@/composables/useAssets'
import SupplierPicker from '@/components/SupplierPicker.vue'
import { created, updated } from '@/lib/audit'
import { validatePlan, type PlanRow } from '@/services/maintenance'
import { isoDate } from '@/shared/format'
import type { Assignee, UserProfile } from '@/shared/types'

/** Add or edit a maintenance plan (admins). */
const props = defineProps<{ plan: PlanRow | null }>()
const open = defineModel<boolean>({ required: true })
const auth = useAuth()
const catalog = useCatalog()
const { rows: assets } = useAssets(ref(undefined))

const task = ref('')
const scope = ref<'type' | 'asset'>('type')
const itemTypeId = ref<string | null>(null)
const assetId = ref<string | null>(null)
const every = ref<number | string>(3)
const unit = ref<'days' | 'months'>('months')
const checklist = ref('')
const startDate = ref(isoDate())
const assignTo = ref<'none' | 'tech' | 'supplier'>('none')
const techId = ref<string | null>(null)
const supplierId = ref<string | null>(null)
const supplierName = ref('')
const active = ref(true)
const error = ref('')
const saving = ref(false)
const technicians = ref<{ title: string; value: string }[]>([])

watch(open, async (o) => {
  if (!o) return
  const p = props.plan
  task.value = p?.task ?? ''
  scope.value = p?.assetId ? 'asset' : 'type'
  itemTypeId.value = p?.itemTypeId ?? null
  assetId.value = p?.assetId ?? null
  every.value = p?.every ?? 3
  unit.value = p?.unit ?? 'months'
  checklist.value = (p?.checklist ?? []).join('\n')
  startDate.value = p?.startDate ?? isoDate()
  assignTo.value = !p?.assignee ? 'none' : p.assignee.userId ? 'tech' : 'supplier'
  techId.value = p?.assignee?.userId ?? null
  supplierId.value = p?.supplierId ?? null
  supplierName.value = p?.assignee && !p.assignee.userId ? p.assignee.name : ''
  active.value = p?.active ?? true
  error.value = ''
  if (!technicians.value.length) {
    const s = await getDocs(
      query(collection(db, 'users'), where('roles', 'array-contains', 'technician')),
    )
    technicians.value = s.docs
      .map((d) => ({ value: d.id, ...(d.data() as UserProfile) }))
      .filter((u) => u.active)
      .map((u) => ({ value: u.value, title: u.name }))
  }
})

const typeItems = computed(() =>
  catalog.types
    .filter((t) => t.trackingMode === 'individual' && (t.active || t.id === itemTypeId.value))
    .map((t) => ({ value: t.id, title: t.name })),
)
const assetItems = computed(() =>
  assets.value
    .filter((a) => !['scrapped', 'sold'].includes(a.status))
    .map((a) => ({ value: a.id, title: `${a.assetTag} ${a.name} (${a.locationName})` })),
)

async function save() {
  error.value = ''
  const scoped =
    scope.value === 'type'
      ? { itemTypeId: itemTypeId.value, assetId: null }
      : { itemTypeId: null, assetId: assetId.value }
  const data = {
    task: task.value.trim(),
    ...scoped,
    every: Number(every.value),
    unit: unit.value,
    checklist: checklist.value
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean),
    startDate: startDate.value,
  }
  const err = validatePlan(data)
  if (err) return (error.value = err)
  let assignee: Assignee | null = null
  if (assignTo.value === 'tech') {
    const t = technicians.value.find((x) => x.value === techId.value)
    if (!t) return (error.value = 'Choose the technician.')
    assignee = { userId: t.value, name: t.title, company: null }
  }
  if (assignTo.value === 'supplier') {
    if (!supplierId.value) return (error.value = 'Choose the service supplier.')
    assignee = { userId: null, name: supplierName.value, company: supplierName.value }
  }
  const a = assets.value.find((x) => x.id === data.assetId)
  const scopeLabel = data.assetId
    ? `${a?.assetTag} ${a?.name}`
    : (catalog.types.find((t) => t.id === data.itemTypeId)?.name ?? '')
  const doc_ = {
    ...data,
    scopeLabel,
    assignee,
    supplierId: assignTo.value === 'supplier' ? supplierId.value : null,
    active: active.value,
  }
  saving.value = true
  try {
    if (props.plan)
      await updateDoc(doc(db, 'maintenancePlans', props.plan.id), {
        ...doc_,
        ...updated(auth.actor()),
      })
    else await addDoc(collection(db, 'maintenancePlans'), { ...doc_, ...created(auth.actor()) })
    open.value = false
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="600" :fullscreen="$vuetify.display.xs" scrollable>
    <v-card :title="plan ? 'Edit maintenance plan' : 'New maintenance plan'">
      <v-card-text>
        <v-text-field v-model="task" label="Task" placeholder="Belt and deck check" />
        <v-btn-toggle v-model="scope" mandatory density="compact" color="primary" class="mb-4">
          <v-btn value="type">Every machine of a type</v-btn>
          <v-btn value="asset">One machine</v-btn>
        </v-btn-toggle>
        <v-select
          v-if="scope === 'type'"
          v-model="itemTypeId"
          :items="typeItems"
          label="Item type"
        />
        <v-autocomplete v-else v-model="assetId" :items="assetItems" label="Machine" />
        <div class="d-flex ga-2">
          <v-text-field
            v-model="every"
            type="number"
            min="1"
            label="Every"
            style="max-width: 120px"
          />
          <v-select
            v-model="unit"
            :items="[
              { value: 'days', title: 'days' },
              { value: 'months', title: 'months' },
            ]"
            style="max-width: 160px"
          />
          <v-text-field v-model="startDate" type="date" label="First due" />
        </div>
        <v-textarea v-model="checklist" label="Checklist (one item per line)" rows="3" auto-grow />
        <v-select
          v-model="assignTo"
          :items="[
            { value: 'none', title: 'Leave for an admin to assign' },
            { value: 'tech', title: 'A technician' },
            { value: 'supplier', title: 'A service supplier' },
          ]"
          label="Assign new jobs to"
        />
        <v-select
          v-if="assignTo === 'tech'"
          v-model="techId"
          :items="technicians"
          label="Technician"
          no-data-text="No active technician users."
        />
        <SupplierPicker
          v-if="assignTo === 'supplier'"
          v-model="supplierId"
          kind="servicing"
          label="Service supplier"
          @picked="(p) => (supplierName = p?.name ?? '')"
        />
        <v-switch v-if="plan" v-model="active" label="Active" color="primary" hide-details />
        <v-alert v-if="error" v-reveal type="error" density="compact" class="mt-2">{{
          error
        }}</v-alert>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="open = false">Cancel</v-btn>
        <v-btn color="primary" variant="flat" :loading="saving" @click="save">Save</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
