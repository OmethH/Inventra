<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useAuth } from '@/stores/auth'
import { useCatalog } from '@/stores/catalog'
import { useLocations } from '@/stores/locations'
import { addStock, isValidQuantity } from '@/services/stock'
import SupplierPicker from '@/components/SupplierPicker.vue'
import { linkToBill } from '@/services/bills'

/** fromBill: adding stock straight from a pending bill (pre-filled, then linked to it). */
const props = defineProps<{
  locationId?: string
  categoryId?: string
  fromBill?: { id: string; supplierId: string; supplierName: string; billDate: string }
}>()
const open = defineModel<boolean>({ required: true })
const auth = useAuth()
const catalog = useCatalog()
const locations = useLocations()

const locSel = ref('')
const typeId = ref('')
const catSel = ref('')
const quantity = ref<number | null>(null)
const purchaseDate = ref<string | null>(null)
const cost = ref<number | null>(null)
const supplierId = ref<string | null>(null)
const supplierName = ref<string | null>(null)
const note = ref('')
const formRef = ref<{ validate: () => Promise<{ valid: boolean }> } | null>(null)
const error = ref('')
const saving = ref(false)

const locationItems = computed(() =>
  locations.list
    .filter((l) => l.active && l.type !== 'scrap')
    .map((l) => ({ title: l.name, value: l.id })),
)
const typeItems = computed(() =>
  catalog.activeTypes
    .filter((t) => t.trackingMode === 'quantity')
    .map((t) => ({ title: t.name, value: t.id })),
)
const categoryItems = computed(() =>
  catalog
    .categoriesOf(typeId.value)
    .filter((c) => c.active)
    .map((c) => ({ title: c.name, value: c.id })),
)

watch(open, (o) => {
  if (!o) return
  error.value = ''
  locSel.value = props.locationId ?? ''
  const cat = props.categoryId
    ? catalog.categories.find((c) => c.id === props.categoryId)
    : undefined
  typeId.value = cat?.itemTypeId ?? ''
  catSel.value = cat?.id ?? ''
  quantity.value = null
  purchaseDate.value = null
  cost.value = null
  supplierId.value = props.fromBill?.supplierId ?? null
  supplierName.value = props.fromBill?.supplierName ?? null
  if (props.fromBill) purchaseDate.value = props.fromBill.billDate
  note.value = ''
})
watch(typeId, () => {
  if (!categoryItems.value.some((c) => c.value === catSel.value)) catSel.value = ''
})

const required = (v: unknown) => !!v || 'Required'
const qtyRule = (v: unknown) => isValidQuantity(v) || 'Whole number, at least 1'
const costRule = (v: unknown) => v === null || v === '' || Number(v) >= 0 || 'Must be 0 or more'

async function save() {
  if (!(await formRef.value?.validate())?.valid) return
  saving.value = true
  error.value = ''
  try {
    const loc = locations.byId[locSel.value]
    const c = cost.value as number | string | null
    await addStock(
      {
        location: { id: loc.id, name: loc.name },
        categoryId: catSel.value,
        quantity: quantity.value!,
        purchase: {
          date: purchaseDate.value || null,
          cost: c === null || c === '' ? null : Number(c),
          supplier: supplierId.value ? supplierName.value : null,
          supplierId: supplierId.value,
        },
        note: note.value,
      },
      auth.actor(),
    )
    if (props.fromBill) {
      const t = catalog.type(typeId.value)
      const c = catalog.categories.find((x) => x.id === catSel.value)
      await linkToBill(
        props.fromBill.id,
        {
          stockLines: [
            {
              categoryId: catSel.value,
              locationId: loc.id,
              quantity: quantity.value!,
              label: `${t?.name ?? ''} ${c?.name ?? ''}`.trim(),
              locationName: loc.name,
            },
          ],
        },
        auth.actor(),
      )
    }
    open.value = false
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
  <v-dialog v-model="open" max-width="560" :fullscreen="$vuetify.display.xs" scrollable>
    <v-card title="Add stock">
      <v-card-text>
        <v-form ref="formRef" @submit.prevent="save">
          <v-select v-model="locSel" :items="locationItems" label="Location" :rules="[required]" />
          <v-row density="compact">
            <v-col cols="12" sm="6">
              <v-select v-model="typeId" :items="typeItems" label="Type" :rules="[required]" />
            </v-col>
            <v-col cols="12" sm="6">
              <v-select
                v-model="catSel"
                :items="categoryItems"
                label="Category"
                :rules="[required]"
                :disabled="!typeId"
                :no-data-text="
                  typeId
                    ? 'No active categories. Add them under Item types.'
                    : 'Choose a type first'
                "
              />
            </v-col>
          </v-row>
          <v-text-field
            v-model.number="quantity"
            label="Quantity to add"
            type="number"
            min="1"
            step="1"
            :rules="[qtyRule]"
          />
          <div class="text-subtitle-2 text-medium-emphasis mb-2">Purchase (optional)</div>
          <v-row density="compact">
            <v-col cols="12" sm="6"
              ><v-text-field v-model="purchaseDate" label="Purchase date" type="date"
            /></v-col>
            <v-col cols="12" sm="6">
              <v-text-field
                v-model.number="cost"
                label="Total cost"
                prefix="LKR"
                type="number"
                min="0"
                :rules="[costRule]"
              />
            </v-col>
          </v-row>
          <SupplierPicker
            v-model="supplierId"
            kind="equipment"
            :disabled="!!fromBill"
            @picked="(s) => (supplierName = s?.name ?? null)"
          />
          <v-text-field v-model="note" label="Note" placeholder="e.g. Opening stock" />
          <v-alert v-if="error" v-reveal type="error" density="compact" class="mt-2">{{
            error
          }}</v-alert>
        </v-form>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="open = false">Cancel</v-btn>
        <v-btn color="primary" variant="flat" :loading="saving" @click="save">Add</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
