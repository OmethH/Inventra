<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAuth } from '@/stores/auth'
import type { TransferRow } from '@/composables/useTransfers'
import { reverseTransfer } from '@/services/transfers'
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
    !props.transfer.reversalOf,
)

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
        <v-list density="compact">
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
        <v-alert v-if="error" type="error" density="compact" class="mt-2">{{ error }}</v-alert>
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
        <v-spacer />
        <v-btn @click="open = false">Close</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
