<script setup lang="ts">
import SelectAll from '@/components/SelectAll.vue'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '@/stores/auth'
import { useCatalog } from '@/stores/catalog'
import { useLocations } from '@/stores/locations'
import { useSuppliers } from '@/stores/suppliers'
import { useAssets } from '@/composables/useAssets'
import type { BillRow } from '@/composables/useApprovals'
import SupplierPicker from '@/components/SupplierPicker.vue'
import {
  createBill,
  findDuplicates,
  MAX_FILE_BYTES,
  updateBill,
  validateBill,
  type BillInput,
} from '@/services/bills'
import type { BillStockLine } from '@/shared/types'

/** Upload a bill (bill = null), or edit / fix-and-resubmit one (uploader, not yet approved). */
const props = defineProps<{ bill: BillRow | null; presetSupplierId?: string }>()
const open = defineModel<boolean>({ required: true })
const router = useRouter()
const auth = useAuth()
const catalog = useCatalog()
const locations = useLocations()
const suppliers = useSuppliers()
const { rows: assets } = useAssets(ref(undefined))

const supplierId = ref<string | null>(null)
const supplierBillNo = ref('')
const billDate = ref('')
const amount = ref<number | string | null>(null)
const narration = ref('')
const assetIds = ref<string[]>([])
const lines = ref<BillStockLine[]>([])
const file = ref<File | null>(null) // single-file v-file-input models one File
const replaceFile = ref(false)
const duplicates = ref<string[]>([])
const confirmedDup = ref(false)
const error = ref('')
const saving = ref(false)
const progress = ref('')

// new stock line being added
const lineLoc = ref('')
const lineType = ref('')
const lineCat = ref('')
const lineQty = ref<number | null>(null)

const assetItems = computed(() =>
  assets.value
    .filter((a) => !['scrapped', 'sold'].includes(a.status))
    .sort((a, b) => a.assetTag.localeCompare(b.assetTag))
    .map((a) => ({ title: `${a.assetTag} ${a.name} · ${a.locationName}`, value: a.id })),
)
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
const catItems = computed(() =>
  catalog
    .categoriesOf(lineType.value)
    .filter((c) => c.active)
    .map((c) => ({ title: c.name, value: c.id })),
)

watch(open, (o) => {
  if (!o) return
  const b = props.bill
  error.value = ''
  progress.value = ''
  duplicates.value = []
  confirmedDup.value = false
  file.value = null
  replaceFile.value = !b?.file
  supplierId.value = b?.supplierId ?? props.presetSupplierId ?? null
  supplierBillNo.value = b?.supplierBillNo ?? ''
  billDate.value =
    b?.billDate ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date())
  amount.value = b?.amount ?? null
  narration.value = b?.narration ?? ''
  assetIds.value = [...(b?.linkedAssetIds ?? [])]
  lines.value = (b?.linkedStockLines ?? []).map((l) => ({ ...l }))
  lineLoc.value = lineType.value = lineCat.value = ''
  lineQty.value = null
})
watch([supplierId, supplierBillNo], () => {
  duplicates.value = []
  confirmedDup.value = false
})

function addLine() {
  const loc = locations.byId[lineLoc.value]
  const t = catalog.type(lineType.value)
  const c = catalog.categories.find((x) => x.id === lineCat.value)
  const q = Number(lineQty.value)
  if (!loc || !t || !c || !Number.isInteger(q) || q < 1)
    return (error.value = 'Choose location, type, category and a whole quantity of at least 1.')
  error.value = ''
  lines.value.push({
    categoryId: c.id,
    locationId: loc.id,
    quantity: q,
    label: `${t.name} ${c.name}`,
    locationName: loc.name,
  })
  lineCat.value = ''
  lineQty.value = null
}

const input = (): BillInput => {
  const s = supplierId.value ? suppliers.byId[supplierId.value] : null
  return {
    supplier: { id: s?.id ?? '', name: s?.name ?? '' },
    supplierBillNo: supplierBillNo.value,
    billDate: billDate.value,
    amount: amount.value === '' || amount.value == null ? NaN : Number(amount.value),
    narration: narration.value,
    linkedAssetIds: assetIds.value,
    linkedStockLines: lines.value,
  }
}

async function save() {
  error.value = ''
  const b = input()
  const f = replaceFile.value ? file.value : undefined
  const err = validateBill(b, f)
  if (err) return (error.value = err)
  if (!props.bill && !f) return (error.value = 'Attach the bill (PDF or photo).')
  saving.value = true
  try {
    if (!confirmedDup.value) {
      duplicates.value = await findDuplicates(b.supplier.id, b.supplierBillNo, props.bill?.id)
      if (duplicates.value.length) {
        confirmedDup.value = true // second click saves anyway
        return
      }
    }
    progress.value = f ? 'Uploading the file…' : 'Saving…'
    if (props.bill) {
      await updateBill(props.bill, b, f, auth.actor())
      open.value = false
    } else {
      const { id } = await createBill(b, f!, auth.actor())
      open.value = false
      router.push(`/bills/${id}`)
    }
  } catch (e) {
    error.value =
      (e as { code?: string }).code === 'permission-denied'
        ? 'You do not have permission to do this.'
        : (e as Error).message
  } finally {
    saving.value = false
    progress.value = ''
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="720" :fullscreen="$vuetify.display.xs" scrollable>
    <v-card
      :title="
        bill
          ? bill.status === 'rejected'
            ? `Fix and resubmit ${bill.billNo}`
            : `Edit ${bill.billNo}`
          : 'Upload bill'
      "
    >
      <v-card-text>
        <v-alert
          v-if="bill?.status === 'rejected'"
          type="warning"
          variant="tonal"
          density="compact"
          class="mb-3"
        >
          Rejected by {{ bill.rejection?.by.name }}: {{ bill.rejection?.reason }}
        </v-alert>
        <SupplierPicker
          v-model="supplierId"
          :disabled="!!supplierId && (!!bill || !!props.presetSupplierId)"
        />
        <v-row density="compact">
          <v-col cols="12" sm="4"
            ><v-text-field v-model="supplierBillNo" label="Supplier's bill no"
          /></v-col>
          <v-col cols="12" sm="4"
            ><v-text-field v-model="billDate" label="Bill date" type="date"
          /></v-col>
          <v-col cols="12" sm="4">
            <v-text-field v-model="amount" label="Amount" prefix="LKR" type="number" min="0" />
          </v-col>
        </v-row>
        <v-textarea v-model="narration" label="Narration" rows="2" auto-grow />

        <div v-if="bill?.file && !replaceFile" class="d-flex align-center ga-2 mb-4">
          <v-icon icon="mdi-paperclip" />{{ bill.file.name }}
          <v-btn size="small" variant="text" @click="replaceFile = true">Replace file</v-btn>
        </div>
        <v-file-input
          v-else
          v-model="file"
          label="Bill file (PDF or photo, max 10 MB)"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          prepend-icon="mdi-paperclip"
          :rules="[(v: File | null) => !v || v.size <= MAX_FILE_BYTES || 'Larger than 10 MB']"
        />

        <div class="text-subtitle-2 mt-2">Equipment on this bill</div>
        <v-autocomplete
          v-model="assetIds"
          :items="assetItems"
          label="Link existing equipment"
          multiple
          chips
          closable-chips
          hint="New machines can be added from the bill page after saving."
          persistent-hint
        >
          <template #prepend-item><SelectAll v-model="assetIds" :items="assetItems" /></template>
        </v-autocomplete>
        <div class="text-subtitle-2 mt-4">Stock on this bill</div>
        <v-table v-if="lines.length" density="compact">
          <tbody>
            <tr v-for="(l, i) in lines" :key="i">
              <td>{{ l.quantity }} x {{ l.label }}</td>
              <td>{{ l.locationName }}</td>
              <td class="text-end">
                <v-btn icon="mdi-close" size="x-small" variant="text" @click="lines.splice(i, 1)" />
              </td>
            </tr>
          </tbody>
        </v-table>
        <v-row density="compact" class="mt-1">
          <v-col cols="12" sm="3"
            ><v-select v-model="lineLoc" :items="locationItems" label="Location" density="compact"
          /></v-col>
          <v-col cols="12" sm="3"
            ><v-select v-model="lineType" :items="typeItems" label="Type" density="compact"
          /></v-col>
          <v-col cols="12" sm="3"
            ><v-select
              v-model="lineCat"
              :items="catItems"
              label="Category"
              density="compact"
              :disabled="!lineType"
          /></v-col>
          <v-col cols="8" sm="2"
            ><v-text-field
              v-model.number="lineQty"
              label="Qty"
              type="number"
              min="1"
              density="compact"
          /></v-col>
          <v-col cols="4" sm="1"
            ><v-btn icon="mdi-plus" variant="tonal" title="Add line" @click="addLine"
          /></v-col>
        </v-row>
        <p class="text-caption text-medium-emphasis">
          Linking does not change stock counts: add the stock itself with "Add stock from this bill"
          on the bill page.
        </p>

        <v-alert v-if="duplicates.length" type="warning" density="compact" class="mt-2">
          This supplier bill number is already on {{ duplicates.join(', ') }}. Save again to upload
          it anyway.
        </v-alert>
        <v-alert v-if="progress" type="info" density="compact" class="mt-2">{{ progress }}</v-alert>
        <v-alert v-if="error" v-reveal type="error" density="compact" class="mt-2">{{
          error
        }}</v-alert>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="open = false">Cancel</v-btn>
        <v-btn color="primary" variant="flat" :loading="saving" @click="save">
          {{
            duplicates.length ? 'Save anyway' : bill?.status === 'rejected' ? 'Resubmit' : 'Save'
          }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
