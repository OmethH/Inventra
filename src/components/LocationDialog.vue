<script setup lang="ts">
import { ref, watch } from 'vue'
import { useAuth } from '@/stores/auth'
import type { LocationRow } from '@/stores/locations'
import { createLocation, updateLocation, type LocationForm } from '@/services/locations'
import { isValidCode } from '@/lib/codes'
import { LOCATION_TYPE_LABELS } from '@/shared/types'

const props = defineProps<{ location: LocationRow | null }>() // null = create
const open = defineModel<boolean>({ required: true })
const auth = useAuth()

const types = (['branch', 'head_office', 'warehouse'] as const).map((t) => ({
  title: LOCATION_TYPE_LABELS[t],
  value: t,
}))
const form = ref<LocationForm>({ name: '', code: '', type: 'branch', address: '', active: true })
const formRef = ref<{ validate: () => Promise<{ valid: boolean }> } | null>(null)
const error = ref('')
const saving = ref(false)

watch(open, (o) => {
  if (!o) return
  error.value = ''
  const l = props.location
  form.value = l
    ? {
        name: l.name,
        code: l.code,
        type: l.type as LocationForm['type'],
        address: l.address,
        active: l.active,
      }
    : { name: '', code: '', type: 'branch', address: '', active: true }
})

const required = (v: string) => !!v?.trim() || 'Required'
const codeRule = (v: string) => isValidCode(v) || 'Up to 10 letters or digits, no spaces'

async function save() {
  if (!(await formRef.value?.validate())?.valid) return
  saving.value = true
  error.value = ''
  try {
    if (props.location) {
      const { code: _code, ...rest } = form.value
      await updateLocation(props.location.id, rest, auth.actor())
    } else await createLocation(form.value, auth.actor())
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
  <v-dialog v-model="open" max-width="520" :fullscreen="$vuetify.display.xs">
    <v-card :title="location ? `Edit ${location.name}` : 'Add location'">
      <v-card-text>
        <v-form ref="formRef" @submit.prevent="save">
          <v-text-field v-model="form.name" label="Name" :rules="[required]" />
          <v-text-field
            v-model="form.code"
            label="Code"
            :rules="[codeRule]"
            :disabled="!!location"
            :hint="location ? 'Code cannot be changed' : 'Short unique code, e.g. B4'"
            persistent-hint
          />
          <v-select v-model="form.type" :items="types" label="Type" class="mt-2" />
          <v-textarea v-model="form.address" label="Address" rows="2" auto-grow />
          <v-switch v-model="form.active" label="Active" color="primary" hide-details />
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
