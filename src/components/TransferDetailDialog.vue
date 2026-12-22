<script setup lang="ts">
import SelectAll from '@/components/SelectAll.vue'
import { computed, reactive, ref, watch } from 'vue'
import { useAuth } from '@/stores/auth'
import type { TransferRow } from '@/composables/useTransfers'
import { receiptShort, receiveTransfer, reverseTransfer } from '@/services/transfers'
import { fmtDateTime, fmtLKR, lineLabel } from '@/shared/format'

const props = defineProps<{ transfer: TransferRow | null }>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ open: [id: string] }>()
const auth = useAuth()
const busy = ref(false)
const error = ref('')
const canReverse = computed(
  () =>
    auth.hasRole('admin') &&
    props.transfer &&
    !props.transfer.reversedBy &&
    !props.transfer.reversalOf &&
    props.transfer.status !== 'in_transit' &&
    !receiptShort(props.transfer),
)
const inTransit = computed(() => props.transfer?.status === 'in_transit')
const canReceive = computed(
  () =>
    inTransit.value &&
    (auth.hasRole('admin') ||
      (auth.hasRole('location_manager') &&
        !!auth.profile?.locationIds.includes(props.transfer!.toLocationId))),
)
// Receive form: everything ticked as arrived by default.
const receiving = ref(false)
const arrivedItems = computed(() =>
  (props.transfer?.lines ?? []).flatMap((l) => (l.kind === 'asset' ? [l.assetId] : [])),
)
const got = reactive<{ qty: Record<string, number>; assets: string[]; note: string }>({
  qty: {},
  assets: [],
  note: '',
})
watch(
  [() => props.transfer?.id, open], // each compared on its own: snapshot updates must not wipe the form
  () => {
    receiving.value = false
    error.value = ''
    const t = props.transfer
    got.qty = t ? { ...t.stockQty } : {}
    got.assets = t ? [...t.assetIds] : []
    got.note = ''
  },
)
const short = computed(
  () =>
    !!props.transfer &&
    receiptShort(props.transfer, {
      stockQty: got.qty,
      assetIds: got.assets,
    } as never),
)
async function receive() {
  busy.value = true
  error.value = ''
  try {
    await receiveTransfer(
      props.transfer!,
      { stockQty: { ...got.qty }, assetIds: [...got.assets], note: got.note },
      auth.actor(),
    )
    receiving.value = false
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}

async function reverse() {
  const t = props.transfer!
  if (!confirm(`Reverse ${t.transferNo}? This moves everything back to ${t.fromLocationName}.`))
    return
  busy.value = true
  error.value = ''
  try {
    const r = await reverseTransfer(t, auth.actor())
    emit('open', r.id)
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="640" :fullscreen="$vuetify.display.xs" scrollable>
    <v-card
      v-if="transfer"
      :title="transfer.transferNo"
      :subtitle="fmtDateTime(transfer.date.toDate())"
    >
      <v-card-text>
        <div class="mb-2">
          <strong>{{ transfer.fromLocationName }}</strong> →
          <strong>{{ transfer.toLocationName }}</strong> · by {{ transfer.createdBy.name }}
        </div>
        <v-alert v-if="inTransit" type="info" variant="tonal" density="compact" class="mb-2">
          In transit: not yet counted at {{ transfer.toLocationName }} until it is received.
        </v-alert>
        <v-alert
          v-if="transfer.received"
          :type="receiptShort(transfer) ? 'warning' : 'success'"
          variant="tonal"
          density="compact"
          class="mb-2"
        >
          Received by {{ transfer.received.by.name }}
          <template v-if="transfer.received.at">
            on {{ fmtDateTime(transfer.received.at.toDate()) }}</template
          >.
          <template v-if="receiptShort(transfer)">
            Not everything arrived: {{ transfer.received.note }}</template
          >
        </v-alert>
        <v-alert
          v-if="transfer.disposal"
          type="warning"
          variant="tonal"
          density="compact"
          class="mb-2"
        >
          Disposal: {{ transfer.disposal.outcome === 'sold' ? 'Sold' : 'Scrapped' }}
          <template v-if="transfer.disposal.outcome === 'sold'">
            to {{ transfer.disposal.buyer }} for {{ fmtLKR(transfer.disposal.amount ?? 0) }}
          </template>
        </v-alert>
        <v-alert
          v-if="transfer.reversedBy"
          type="info"
          variant="tonal"
          density="compact"
          class="mb-2"
        >
          Reversed by
          <a href="#" @click.prevent="emit('open', transfer.reversedBy.id)">{{
            transfer.reversedBy.transferNo
          }}</a>
        </v-alert>
        <v-alert
          v-if="transfer.reversalOf"
          type="info"
          variant="tonal"
          density="compact"
          class="mb-2"
        >
          Reversal of
          <a href="#" @click.prevent="emit('open', transfer.reversalOf.id)">{{
            transfer.reversalOf.transferNo
          }}</a>
        </v-alert>
        <div v-if="receiving">
          <div class="text-subtitle-2 mb-2">What arrived?</div>
          <SelectAll
            v-if="arrivedItems.length > 1"
            v-model="got.assets"
            :items="arrivedItems"
            checkbox
          />
          <template v-for="(l, i) in transfer.lines" :key="'r' + i">
            <v-number-input
              v-if="l.kind === 'stock'"
              v-model="got.qty[l.categoryId]"
              :label="`${l.itemTypeName} ${l.categoryName} (sent ${l.quantity})`"
              :min="0"
              :max="l.quantity"
              control-variant="split"
              density="compact"
            />
            <v-checkbox
              v-else
              v-model="got.assets"
              :value="l.assetId"
              :label="`${lineLabel(l)} arrived`"
              density="compact"
              hide-details
            />
          </template>
          <v-textarea
            v-model="got.note"
            :label="short ? 'What happened to what did not arrive? (required)' : 'Note (optional)'"
            rows="2"
            auto-grow
            class="mt-2"
          />
        </div>
        <v-list v-else density="compact">
          <v-list-item
            v-for="(l, i) in transfer.lines"
            :key="i"
            :title="lineLabel(l)"
            :to="
              l.kind === 'asset' ? `/equipment/${l.assetId}` : `/stock/categories/${l.categoryId}`
            "
          />
        </v-list>
        <div v-if="transfer.reason" class="text-body-2 mt-2">Note: {{ transfer.reason }}</div>
        <v-alert v-if="error" v-reveal type="error" density="compact" class="mt-2">{{
          error
        }}</v-alert>
      </v-card-text>
      <v-card-actions>
        <v-btn
          v-if="canReverse"
          color="warning"
          prepend-icon="mdi-undo"
          :loading="busy"
          @click="reverse"
        >
          Reverse transfer
        </v-btn>
        <v-btn
          v-if="canReceive && !receiving"
          color="primary"
          variant="flat"
          prepend-icon="mdi-truck-check"
          @click="receiving = true"
        >
          Receive
        </v-btn>
        <v-spacer />
        <template v-if="receiving">
          <v-btn @click="receiving = false">Back</v-btn>
          <v-btn color="primary" variant="flat" :loading="busy" @click="receive">
            Confirm received
          </v-btn>
        </template>
        <v-btn v-else @click="open = false">Close</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
