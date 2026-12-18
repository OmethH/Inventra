<script setup lang="ts">
import ExportMenu from '@/components/ExportMenu.vue'
import { fmtDate, lineLabel, transferLineText } from '@/shared/format'
import { computed, ref, toRef } from 'vue'
import { useTransfers } from '@/composables/useTransfers'
import TransferDetailDialog from '@/components/TransferDetailDialog.vue'

/** A location's "Transfers in" or "Transfers out": one line per item moved. */
const props = defineProps<{ locationId: string; direction: 'in' | 'out' }>()
const { rows, loading } = useTransfers(toRef(props, 'locationId'))
const items = computed(() =>
  rows.value
    .filter(
      (t) => (props.direction === 'in' ? t.toLocationId : t.fromLocationId) === props.locationId,
    )
    .flatMap((t) =>
      t.lines.map((l, i) => ({
        key: `${t.id}-${i}`,
        t,
        line: l,
        text: transferLineText(t, l, props.direction),
      })),
    ),
)
defineExpose({ items })
const exportRows = () => [
  ['No', 'Date', 'From', 'To', 'Item', 'Qty', 'Reason', 'By'],
  ...items.value.map(({ t, line }) => [
    t.transferNo,
    fmtDate(t.date.toDate()),
    t.fromLocationName,
    t.toLocationName,
    lineLabel(line),
    line.kind === 'stock' ? line.quantity : 1,
    t.reason,
    t.createdBy.name,
  ]),
]
const dialog = ref(false)
const selectedId = ref<string | null>(null)
const selected = computed(() => rows.value.find((t) => t.id === selectedId.value) ?? null)
function show(id: string) {
  selectedId.value = id
  dialog.value = true
}
</script>

<template>
  <div>
    <div class="d-flex mb-2">
      <v-spacer /><ExportMenu :name="`transfers-${direction}`" :rows="exportRows" />
    </div>
    <v-progress-linear v-if="loading" indeterminate />
    <v-list v-else-if="items.length" density="compact">
      <v-list-item
        v-for="i in items"
        :key="i.key"
        :title="i.text"
        :subtitle="i.t.status === 'in_transit' ? `${i.t.transferNo} · in transit` : i.t.transferNo"
        @click="show(i.t.id)"
      />
    </v-list>
    <v-empty-state
      v-else
      :title="direction === 'in' ? 'No transfers in yet' : 'No transfers out yet'"
    />
    <TransferDetailDialog v-model="dialog" :transfer="selected" @open="show" />
  </div>
</template>
