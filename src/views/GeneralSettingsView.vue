<script setup lang="ts">
import { ref, watch } from 'vue'
import { useAuth } from '@/stores/auth'
import { useSettings } from '@/stores/settings'

const auth = useAuth()
const settings = useSettings()
const form = ref({ ...settings.general })
watch(
  () => settings.general,
  (g) => (form.value = { ...g }),
)
const saving = ref(false)
const message = ref('')
const error = ref('')

async function save() {
  error.value = ''
  message.value = ''
  const pct = Number(form.value.repairReplacePct)
  if (!Number.isInteger(pct) || pct < 1 || pct > 500)
    return (error.value = 'Repair-or-replace threshold must be a whole number from 1 to 500.')
  saving.value = true
  try {
    await settings.save({ ...form.value, repairReplacePct: pct }, auth.actor())
    message.value = 'Saved.'
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <v-container style="max-width: 760px">
    <h1 class="text-h5 mb-4">General settings</h1>
    <v-card variant="outlined">
      <v-card-text>
        <v-switch
          v-model="form.twoStepTransfers"
          color="primary"
          label="Two-step transfers"
          hint="On: transfers stay In transit until the destination confirms receipt (with any shortfall). Off: items arrive at once. Transfers already in transit can still be received after turning it off."
          persistent-hint
          class="mb-4"
        />
        <v-switch
          v-model="form.approversConfirmStockChecks"
          color="primary"
          label="Approvers may confirm stock checks"
          hint="Admins can always confirm stock-check differences."
          persistent-hint
          class="mb-4"
        />
        <v-text-field
          v-model="form.repairReplacePct"
          type="number"
          min="1"
          max="500"
          suffix="% of purchase cost"
          label="Repair-or-replace threshold"
          hint="The asset register flags machines whose repair costs so far exceed this."
          persistent-hint
          style="max-width: 360px"
        />
      </v-card-text>
      <v-card-actions>
        <v-alert v-if="error" v-reveal type="error" density="compact">{{ error }}</v-alert>
        <span v-if="message" class="text-success ml-2">{{ message }}</span>
        <v-spacer />
        <v-btn color="primary" variant="flat" :loading="saving" @click="save">Save</v-btn>
      </v-card-actions>
    </v-card>
    <div class="mt-4 d-flex ga-2 flex-wrap">
      <v-btn variant="tonal" prepend-icon="mdi-bug" to="/settings/errors">App errors</v-btn>
    </div>
  </v-container>
</template>
