<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { sendPasswordResetEmail } from 'firebase/auth'
import { auth as fbAuth } from '@/firebase'
import { useAuth } from '@/stores/auth'

const auth = useAuth()
const router = useRouter()
const route = useRoute()
const email = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)
const info = ref('')

async function submit() {
  busy.value = true
  error.value = ''
  try {
    await auth.login(email.value.trim(), password.value)
    router.replace((route.query.next as string) || '/')
  } catch {
    error.value = 'Incorrect email or password.'
  } finally {
    busy.value = false
  }
}

async function reset() {
  error.value = ''
  info.value = ''
  if (!email.value.trim()) return (error.value = 'Enter your email first.')
  try {
    await sendPasswordResetEmail(fbAuth, email.value.trim())
  } catch {
    // same message either way: don't reveal which emails have accounts
  }
  info.value = 'If that email has an account, a link to set a new password is on its way.'
}
</script>

<template>
  <v-container class="fill-height justify-center">
    <v-card width="380" max-width="100%" class="pa-4">
      <v-card-title class="text-h5">Inventra</v-card-title>
      <v-card-subtitle>Power World equipment inventory</v-card-subtitle>
      <v-form class="mt-4" @submit.prevent="submit">
        <v-text-field v-model="email" label="Email" type="email" autocomplete="username" required />
        <v-text-field
          v-model="password"
          label="Password"
          type="password"
          autocomplete="current-password"
          required
        />
        <v-alert v-if="error" type="error" density="compact" class="mb-4">{{ error }}</v-alert>
        <v-alert v-if="info" type="info" density="compact" class="mb-4">{{ info }}</v-alert>
        <v-btn type="submit" color="primary" block size="large" :loading="busy">Sign in</v-btn>
        <v-btn variant="text" block class="mt-2" @click="reset">Forgot password?</v-btn>
      </v-form>
    </v-card>
  </v-container>
</template>
