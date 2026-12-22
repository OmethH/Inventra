<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '@/stores/auth'
import { useCatalog } from '@/stores/catalog'
import { useLocations } from '@/stores/locations'
import type { AssetRow } from '@/composables/useAssets'
import { createAsset, updateAsset, type AssetForm } from '@/services/assets'
import { ASSET_STATUS_LABELS, CONDITIONS, EDITABLE_STATUSES } from '@/shared/types'
import SupplierPicker from '@/components/SupplierPicker.vue'
import { linkToBill } from '@/services/bills'

/** asset null = create. fromBill: adding an item straight from a pending bill (pre-filled, then linked). */
const props = defineProps<{
  asset: AssetRow | null
  locationId?: string
  fromBill?: { id: string; supplierId: string; supplierName: string; billDate: string }
}>()
const open = defineModel<boolean>({ required: true })
const auth = useAuth()
const catalog = useCatalog()
const locations = useLocations()
const router = useRouter()

const blank = (): AssetForm => ({
  name: '',
  brand: '',
  model: '',
  serialNo: '',
  status: 'in_use',
  condition: 'New',
  purchaseDate: null,
  purchaseCost: null,
  warrantyEndDate: null,
  supplierId: null,
  supplierName: null,
  notes: '',
})
const form = ref<AssetForm>(blank())
const itemTypeId = ref('')
const selectedLocation = ref('')
const conditionItems: string[] = [...CONDITIONS]
const formRef = ref<{ validate: () => Promise<{ valid: boolean }> } | null>(null)
const error = ref('')
const saving = ref(false)

const typeItems = computed(() =>
  catalog.activeTypes
    .filter((t) => t.trackingMode === 'individual')
    .map((t) => ({ title: `${t.name} (${t.code})`, value: t.id })),
)
const locationItems = computed(() =>
  locations.list
    .filter((l) => l.active && l.type !== 'scrap')
    .map((l) => ({ title: l.name, value: l.id })),
)
// Status is editable only between in_use and in_storage; others are set by repairs/disposals.
const statusLocked = computed(
  () => !!props.asset && !EDITABLE_STATUSES.includes(props.asset.status),
)
const statusItems = computed(() =>
  (statusLocked.value ? [props.asset!.status] : EDITABLE_STATUSES).map((s) => ({
    title: ASSET_STATUS_LABELS[s],
    value: s,
  })),
)

watch(open, (o) => {
  if (!o) return
  error.value = ''
  const a = props.asset
  if (a) {
    const {
      name,
      brand,
      model,
      serialNo,
      status,
      condition,
      purchaseDate,
      purchaseCost,
      warrantyEndDate,
      supplierId,
      supplierName,
      notes,
    } = a
    form.value = {
      name,
      brand,
      model,
      serialNo,
      status,
      condition,
      purchaseDate,
      purchaseCost,
      warrantyEndDate,
      supplierId,
      supplierName: supplierName ?? null,
      notes,
    }
  } else {
    form.value = blank()
    if (props.fromBill)
      Object.assign(form.value, {
        supplierId: props.fromBill.supplierId,
        supplierName: props.fromBill.supplierName,
        purchaseDate: props.fromBill.billDate,
      })
    itemTypeId.value = ''
    selectedLocation.value = props.locationId ?? ''
  }
})
// Default the name to the type name when adding.
watch(itemTypeId, (id) => {
  if (!props.asset && !form.value.name) form.value.name = catalog.type(id)?.name ?? ''
})

const required = (v: unknown) => !!(typeof v === 'string' ? v.trim() : v) || 'Required'
const costRule = (v: unknown) => v === null || v === '' || Number(v) >= 0 || 'Must be 0 or more'

async function save() {
  if (!(await formRef.value?.validate())?.valid) return
  saving.value = true
  error.value = ''
  try {
    if (props.asset) {
      await updateAsset(props.asset.id, form.value, auth.actor())
      open.value = false
    } else {
      const loc = locations.byId[selectedLocation.value]
      const { id } = await createAsset(
        form.value,
        itemTypeId.value,
        { id: loc.id, name: loc.name },
        auth.actor(),
      )
      open.value = false
      if (props.fromBill) await linkToBill(props.fromBill.id, { assetIds: [id] }, auth.actor())
      else router.push(`/equipment/${id}`)
    }
  } catch (e) {
    error.value =
      (e as { code?: string }).code === 'permission-denied'
        ? 'You do not have permission to do this.'
        : (e as Error).message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="720" :fullscreen="$vuetify.display.xs" scrollable>
    <v-card :title="asset ? `Edit ${asset.assetTag}` : 'Add equipment'">
      <v-card-text>
        <v-form ref="formRef" @submit.prevent="save">
          <v-row density="compact">
            <template v-if="!asset">
              <v-col cols="12" sm="6">
                <v-select
                  v-model="itemTypeId"
                  :items="typeItems"
                  label="Type"
                  :rules="[required]"
                />
              </v-col>
              <v-col cols="12" sm="6">
                <v-select
                  v-model="selectedLocation"
                  :items="locationItems"
                  label="Location"
                  :rules="[required]"
                  hint="After this, location changes only by transfer"
                  persistent-hint
                />
              </v-col>
            </template>
            <v-col cols="12" sm="6"
              ><v-text-field v-model="form.name" label="Name" :rules="[required]"
            /></v-col>
            <v-col cols="12" sm="6"
              ><v-text-field v-model="form.serialNo" label="Serial number"
            /></v-col>
            <v-col cols="12" sm="6"><v-text-field v-model="form.brand" label="Brand" /></v-col>
            <v-col cols="12" sm="6"><v-text-field v-model="form.model" label="Model" /></v-col>
            <v-col cols="12" sm="6">
              <v-select
                v-model="form.status"
                :items="statusItems"
                label="Status"
                :disabled="statusLocked"
                :hint="statusLocked ? 'Set by repairs or disposal' : ''"
                persistent-hint
              />
            </v-col>
            <v-col cols="12" sm="6"
              ><v-select v-model="form.condition" :items="conditionItems" label="Condition"
            /></v-col>
            <v-col cols="12" sm="6">
              <v-text-field v-model="form.purchaseDate" label="Purchase date" type="date" />
            </v-col>
            <v-col cols="12" sm="6">
              <v-text-field
                v-model.number="form.purchaseCost"
                label="Purchase cost"
                prefix="LKR"
                type="number"
                min="0"
                :rules="[costRule]"
              />
            </v-col>
            <v-col cols="12" sm="6">
              <v-text-field v-model="form.warrantyEndDate" label="Warranty ends" type="date" />
            </v-col>
            <v-col cols="12" sm="6">
              <SupplierPicker
                v-model="form.supplierId"
                kind="equipment"
                :disabled="!!fromBill"
                @picked="(s) => (form.supplierName = s?.name ?? null)"
              />
            </v-col>
            <v-col cols="12"
              ><v-textarea v-model="form.notes" label="Notes" rows="2" auto-grow
            /></v-col>
          </v-row>
          <v-alert v-if="error" v-reveal type="error" density="compact" class="mt-2">{{
            error
          }}</v-alert>
        </v-form>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="open = false">Cancel</v-btn>
        <v-btn color="primary" variant="flat" :loading="saving" @click="save">Save</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
