<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuth } from '@/stores/auth'

const auth = useAuth()
const router = useRouter()
const route = useRoute()
const email = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)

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
        <v-btn type="submit" color="primary" block size="large" :loading="busy">Sign in</v-btn>
      </v-form>
    </v-card>
  </v-container>
</template>
