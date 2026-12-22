<script setup lang="ts">
import { computed } from 'vue'

/** "Select all" for a multi-select menu (#prepend-item slot) or, with `checkbox`, a checkbox group. */
const model = defineModel<unknown[] | null | undefined>({ required: true })
const props = defineProps<{ items: readonly unknown[]; checkbox?: boolean }>()

const values = computed(() =>
  props.items.map((i) =>
    i !== null && typeof i === 'object' && 'value' in i ? (i as { value: unknown }).value : i,
  ),
)
const all = computed(
  () => values.value.length > 0 && values.value.every((v) => model.value?.includes(v)),
)
const some = computed(() => !all.value && values.value.some((v) => model.value?.includes(v)))
const toggle = () => (model.value = all.value ? [] : [...values.value])
</script>

<template>
  <v-checkbox
    v-if="checkbox"
    :model-value="all"
    :indeterminate="some"
    label="Select all"
    hide-details
    density="compact"
    @update:model-value="toggle"
  />
  <template v-else>
    <v-list-item title="Select all" @click="toggle">
      <template #prepend>
        <v-checkbox-btn :model-value="all" :indeterminate="some" tabindex="-1" />
      </template>
    </v-list-item>
    <v-divider />
  </template>
</template>
