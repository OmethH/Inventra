<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAuth } from '@/stores/auth'
import { useSuppliers } from '@/stores/suppliers'
import SupplierDialog from '@/components/SupplierDialog.vue'
import type { SupplyKind } from '@/shared/types'

/** Searchable supplier dropdown; admins can add a new supplier without leaving the form. */
const props = defineProps<{ label?: string; kind?: SupplyKind; disabled?: boolean }>()
const model = defineModel<string | null>({ required: true }) // supplier id
const emit = defineEmits<{ picked: [s: { id: string; name: string } | null] }>()
const auth = useAuth()
const suppliers = useSuppliers()
const dialog = ref(false)
const typed = ref('')
const items = computed(() =>
  suppliers.list
    .filter(
      (s) =>
        s.id === model.value ||
        (s.active && (!props.kind || !s.supplies.length || s.supplies.includes(props.kind))),
    )
    .map((s) => ({ title: s.name, value: s.id })),
)
function pick(id: string | null) {
  model.value = id
  const s = id ? suppliers.byId[id] : null
  emit('picked', s ? { id: s.id, name: s.name } : null)
}
function onSaved(id: string, name: string) {
  model.value = id
  emit('picked', { id, name })
}
</script>

<template>
  <div class="d-flex align-start ga-1">
    <v-autocomplete
      :model-value="model"
      :items="items"
      :label="label ?? 'Supplier'"
      clearable
      :disabled="disabled"
      no-data-text="No matching supplier"
      @update:model-value="pick"
      @update:search="(s: string) => (typed = s)"
    />
    <v-btn
      v-if="auth.hasRole('admin') && !disabled"
      icon="mdi-plus"
      variant="text"
      title="Add a new supplier"
      aria-label="Add a new supplier"
      class="mt-2"
      @click="dialog = true"
    />
    <SupplierDialog v-model="dialog" :supplier="null" :initial-name="typed" @saved="onSaved" />
  </div>
</template>
