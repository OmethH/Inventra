<script setup lang="ts">
import SelectAll from '@/components/SelectAll.vue'
import { computed, ref, watch } from 'vue'
import { useAuth } from '@/stores/auth'
import { useLocations } from '@/stores/locations'
import { useCatalog } from '@/stores/catalog'
import { useAssets, useStock } from '@/composables/useAssets'
import { createTransfer, validateTransferInput, type TransferInput } from '@/services/transfers'
import { SCRAP_ID, type Disposal } from '@/shared/types'
import { requestDisposal } from '@/services/disposals'

/** To Scrap: instead of moving, sends one disposal request per item for an approver (Phase 3). */
const props = defineProps<{ fromId?: string; assetId?: string; toId?: string }>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ done: [{ id: string; transferNo: string }] }>()
const auth = useAuth()
const locations = useLocations()
const catalog = useCatalog()

const fromSel = ref('')
const toSel = ref('')
const assetIds = ref<string[]>([])
const lines = ref<{ categoryId: string; quantity: number | null }[]>([])
const reason = ref('')
const outcome = ref<Disposal['outcome']>('scrapped')
const buyer = ref('')
const amount = ref<number | null>(null)
const error = ref('')
const saving = ref(false)

// What is at the chosen source location (live).
const fromRef = computed(() => fromSel.value || undefined)
const { rows: assetsHere } = useAssets(fromRef)
const { rows: stockHere } = useStock(fromRef)

const fromItems = computed(() =>
  locations.list.filter((l) => l.type !== 'scrap').map((l) => ({ title: l.name, value: l.id })),
)
const toItems = computed(() =>
  locations.list
    .filter((l) => l.id !== fromSel.value && (l.active || l.type === 'scrap'))
    .map((l) => ({ title: l.type === 'scrap' ? 'Scrap (dispose)' : l.name, value: l.id })),
)
const assetItems = computed(() =>
  assetsHere.value
    .filter((a) => a.status !== 'scrapped' && a.status !== 'sold')
    .sort((a, b) => a.assetTag.localeCompare(b.assetTag))
    .map((a) => ({ title: `${a.assetTag} · ${a.name}`, value: a.id })),
)
const available = (categoryId: string) =>
  stockHere.value.find((s) => s.categoryId === categoryId)?.quantity ?? 0
const stockItems = computed(() =>
  stockHere.value
    .filter((s) => s.quantity > 0)
    .map((s) => ({
      title: `${catalog.type(s.itemTypeId)?.name ?? s.itemTypeName} ${s.categoryName} (${s.quantity} available)`,
      value: s.categoryId,
    })),
)
const toScrap = computed(() => toSel.value === SCRAP_ID)
watch([fromSel, toSel, assetIds, lines], () => (error.value = ''), { deep: true })

watch(open, (o) => {
  if (!o) return
  error.value = ''
  fromSel.value = props.fromId ?? ''
  toSel.value = props.toId ?? ''
  assetIds.value = props.assetId ? [props.assetId] : []
  lines.value = []
  reason.value = ''
  outcome.value = 'scrapped'
  buyer.value = ''
  amount.value = null
})
// Changing the source clears lines that belonged to the old source.
watch(fromSel, (now, before) => {
  if (before && now !== before) {
    assetIds.value = []
    lines.value = []
  }
})

const input = computed<TransferInput>(() => ({
  from: { id: fromSel.value, name: locations.name(fromSel.value) },
  to: { id: toSel.value, name: locations.name(toSel.value) },
  assetIds: assetIds.value,
  stock: lines.value
    .filter((l) => l.categoryId)
    .map((l) => ({ categoryId: l.categoryId, quantity: Number(l.quantity) })),
  reason: reason.value,
  ...(toScrap.value
    ? {
        disposal:
          outcome.value === 'sold'
            ? { outcome: 'sold' as const, buyer: buyer.value, amount: amount.value ?? undefined }
            : { outcome: 'scrapped' as const },
      }
    : {}),
}))
const over = computed(() =>
  lines.value.find((l) => l.categoryId && Number(l.quantity) > available(l.categoryId)),
)

const requested = ref(0)
async function requestScrap() {
  const items = [
    ...assetIds.value.map((id) => ({ kind: 'asset' as const, id })),
    ...input.value.stock.map((l) => ({ kind: 'stock' as const, ...l })),
  ]
  if (!items.length) return (error.value = 'Add at least one item.')
  if (outcome.value === 'sold' && items.length > 1)
    return (error.value = 'Send one item per sale request, so each has its own buyer and amount.')
  if (!reason.value.trim()) return (error.value = 'Give a reason for the disposal.')
  const from = input.value.from
  for (const it of items) {
    const base = {
      from,
      outcome: outcome.value,
      buyer: buyer.value,
      amount: amount.value,
      reason: reason.value,
    }
    if (it.kind === 'asset') {
      const a = assetsHere.value.find((x) => x.id === it.id)!
      await requestDisposal(
        {
          ...base,
          asset: { id: a.id, label: `${a.assetTag} ${a.name}`, itemTypeId: a.itemTypeId },
        },
        auth.actor(),
      )
    } else {
      const st = stockHere.value.find((x) => x.categoryId === it.categoryId)!
      await requestDisposal(
        {
          ...base,
          stock: {
            categoryId: it.categoryId,
            quantity: it.quantity,
            label: `${st.itemTypeName} ${st.categoryName}`,
            itemTypeId: st.itemTypeId,
          },
        },
        auth.actor(),
      )
    }
    requested.value++
  }
  open.value = false
}

async function save() {
  error.value = over.value
    ? `Only ${available(over.value.categoryId)} available for one of the stock lines.`
    : toScrap.value
      ? ''
      : (validateTransferInput(input.value) ?? '')
  if (error.value) return
  saving.value = true
  requested.value = 0
  try {
    if (toScrap.value) return await requestScrap()
    const result = await createTransfer(input.value, auth.actor())
    open.value = false
    emit('done', result)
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
    <v-card :title="toScrap ? 'Dispose (needs approval)' : 'New transfer'">
      <v-card-text>
        <v-row density="compact">
          <v-col cols="12" sm="6"
            ><v-select v-model="fromSel" :items="fromItems" label="From"
          /></v-col>
          <v-col cols="12" sm="6">
            <v-select v-model="toSel" :items="toItems" label="To" :disabled="!fromSel" />
          </v-col>
        </v-row>

        <template v-if="fromSel">
          <v-autocomplete
            v-model="assetIds"
            :items="assetItems"
            label="Equipment"
            multiple
            clear-on-select
            chips
            closable-chips
            :no-data-text="`No equipment at ${locations.name(fromSel)}`"
          >
            <template #prepend-item><SelectAll v-model="assetIds" :items="assetItems" /></template>
          </v-autocomplete>
          <div class="text-subtitle-2 mb-2">Stock items</div>
          <v-row v-for="(l, i) in lines" :key="i" dense align="center">
            <v-col cols="12" sm="7">
              <v-select
                v-model="l.categoryId"
                :items="stockItems"
                label="Item"
                density="compact"
                hide-details
              />
            </v-col>
            <v-col cols="9" sm="4">
              <v-text-field
                v-model.number="l.quantity"
                label="Quantity"
                type="number"
                min="1"
                :max="available(l.categoryId)"
                density="compact"
                hide-details
                :error="!!l.categoryId && Number(l.quantity) > available(l.categoryId)"
              />
            </v-col>
            <v-col cols="3" sm="1">
              <v-btn
                icon="mdi-close"
                variant="text"
                size="small"
                title="Remove"
                aria-label="Remove this stock line"
                @click="lines.splice(i, 1)"
              />
            </v-col>
          </v-row>
          <v-btn
            variant="text"
            prepend-icon="mdi-plus"
            :disabled="!stockItems.length"
            class="mb-2"
            @click="lines.push({ categoryId: '', quantity: 1 })"
          >
            Add stock line
          </v-btn>
        </template>

        <v-card v-if="toScrap" variant="tonal" color="warning" class="pa-3 mb-3">
          <div class="text-subtitle-2 mb-1">Disposal request</div>
          <p class="text-body-2 mb-2">
            Nothing moves yet: each item becomes a request on the Approvals page. When an approver
            approves it, it moves to Scrap with this outcome.
          </p>
          <v-radio-group v-model="outcome" inline hide-details>
            <v-radio label="Scrapped" value="scrapped" />
            <v-radio label="Sold" value="sold" />
          </v-radio-group>
          <v-row v-if="outcome === 'sold'" dense class="mt-2">
            <v-col cols="12" sm="7"
              ><v-text-field v-model="buyer" label="Buyer" hide-details
            /></v-col>
            <v-col cols="12" sm="5">
              <v-text-field
                v-model.number="amount"
                label="Amount"
                prefix="LKR"
                type="number"
                min="0"
                hide-details
              />
            </v-col>
          </v-row>
        </v-card>

        <v-text-field v-model="reason" label="Reason / note" />
        <v-alert v-if="error" v-reveal type="error" density="compact">
          {{ error
          }}<template v-if="requested"> ({{ requested }} request(s) were already sent.)</template>
        </v-alert>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="open = false">Cancel</v-btn>
        <v-btn color="primary" variant="flat" :loading="saving" @click="save">
          {{ toScrap ? 'Request disposal' : 'Transfer' }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
