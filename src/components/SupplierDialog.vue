<script setup lang="ts">
import SelectAll from '@/components/SelectAll.vue'
import { ref, watch } from 'vue'
import { useAuth } from '@/stores/auth'
import { useSuppliers, type SupplierRow } from '@/stores/suppliers'
import {
  createSupplier,
  emptySupplier,
  updateSupplier,
  validateSupplier,
  type SupplierForm,
} from '@/services/suppliers'
import { SUPPLY_LABELS } from '@/shared/types'

const props = defineProps<{ supplier: SupplierRow | null; initialName?: string }>() // null = create
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [id: string, name: string] }>()
const auth = useAuth()
const suppliers = useSuppliers()
const form = ref<SupplierForm>(emptySupplier())
const error = ref('')
const saving = ref(false)
const supplyItems = Object.entries(SUPPLY_LABELS).map(([value, title]) => ({ value, title }))

watch(open, (o) => {
  if (!o) return
  error.value = ''
  const s = props.supplier
  form.value = s
    ? {
        name: s.name,
        contactPerson: s.contactPerson,
        phone: s.phone,
        email: s.email,
        address: s.address,
        supplies: [...s.supplies],
        notes: s.notes,
        active: s.active,
      }
    : { ...emptySupplier(), name: props.initialName ?? '' }
})

async function save() {
  error.value =
    validateSupplier(
      form.value,
      suppliers.list.filter((s) => s.id !== props.supplier?.id),
    ) ?? ''
  if (error.value) return
  saving.value = true
  try {
    const by = auth.actor()
    const id = props.supplier
      ? (await updateSupplier(props.supplier.id, form.value, by), props.supplier.id)
      : await createSupplier(form.value, by)
    emit('saved', id, form.value.name.trim())
    open.value = false
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="560" :fullscreen="$vuetify.display.xs" scrollable>
    <v-card :title="supplier ? 'Edit supplier' : 'Add supplier'">
      <v-card-text>
        <v-text-field v-model="form.name" label="Name" autofocus />
        <v-text-field v-model="form.contactPerson" label="Contact person" />
        <v-row density="compact">
          <v-col cols="12" sm="6"
            ><v-text-field v-model="form.phone" label="Phone" type="tel"
          /></v-col>
          <v-col cols="12" sm="6"
            ><v-text-field v-model="form.email" label="Email" type="email"
          /></v-col>
        </v-row>
        <v-textarea v-model="form.address" label="Address" rows="2" auto-grow />
        <v-select v-model="form.supplies" :items="supplyItems" label="Supplies" multiple chips>
          <template #prepend-item
            ><SelectAll v-model="form.supplies" :items="supplyItems"
          /></template>
        </v-select>
        <v-textarea v-model="form.notes" label="Notes" rows="2" auto-grow />
        <v-switch
          v-if="supplier"
          v-model="form.active"
          label="Active"
          color="primary"
          hide-details
        />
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
