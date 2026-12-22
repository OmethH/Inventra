<script setup lang="ts">
import { ref } from 'vue'
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth'
import { useAuth } from '@/stores/auth'

const auth = useAuth()
const open = ref(false)
const current = ref('')
const next = ref('')
const again = ref('')
const error = ref('')
const done = ref(false)
const busy = ref(false)

function show() {
  current.value = next.value = again.value = error.value = ''
  done.value = false
  open.value = true
}

async function save() {
  error.value = ''
  if (next.value.length < 8) return (error.value = 'The new password needs at least 8 characters.')
  if (next.value !== again.value) return (error.value = 'The two new passwords do not match.')
  const user = auth.user!
  busy.value = true
  try {
    await reauthenticateWithCredential(
      user,
      EmailAuthProvider.credential(user.email!, current.value),
    )
    await updatePassword(user, next.value)
    done.value = true
  } catch (e) {
    const code = (e as { code?: string }).code ?? ''
    error.value = /wrong-password|invalid-credential/.test(code)
      ? 'Your current password is not right.'
      : /too-many-requests/.test(code)
        ? 'Too many attempts. Wait a few minutes and try again.'
        : 'Could not change the password. Try again.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <v-btn icon="mdi-key-variant" title="Change password" @click="show" />
  <v-dialog v-model="open" max-width="420">
    <v-card title="Change password">
      <v-card-text v-if="done">Your password has been changed.</v-card-text>
      <v-card-text v-else>
        <v-text-field
          v-model="current"
          label="Current password"
          type="password"
          autocomplete="current-password"
        />
        <v-text-field
          v-model="next"
          label="New password"
          type="password"
          autocomplete="new-password"
          hint="At least 8 characters"
        />
        <v-text-field
          v-model="again"
          label="New password again"
          type="password"
          autocomplete="new-password"
          @keyup.enter="save"
        />
        <v-alert v-if="error" type="error" variant="tonal" density="compact">{{ error }}</v-alert>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="open = false">{{ done ? 'Close' : 'Cancel' }}</v-btn>
        <v-btn v-if="!done" color="primary" :loading="busy" @click="save">Change password</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
