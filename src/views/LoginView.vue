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
  <v-container class="d-flex align-center justify-center" style="min-height: 100dvh">
    <v-card width="400" max-width="100%" class="pa-6 pa-sm-8">
      <div class="d-flex align-center ga-3 mb-2">
        <div class="login-mark"><v-icon icon="mdi-dumbbell" size="26" /></div>
        <div>
          <div class="text-h5 font-weight-bold" style="line-height: 1.1">Inventra</div>
          <div class="text-body-2 text-medium-emphasis">Power World equipment inventory</div>
        </div>
      </div>
      <v-form class="mt-4" @submit.prevent="submit">
        <v-text-field v-model="email" label="Email" type="email" autocomplete="username" required />
        <v-text-field
          v-model="password"
          label="Password"
          type="password"
          autocomplete="current-password"
          required
        />
        <v-alert v-if="error" v-reveal type="error" density="compact" class="mb-4">{{
          error
        }}</v-alert>
        <v-alert v-if="info" type="info" density="compact" class="mb-4">{{ info }}</v-alert>
        <v-btn type="submit" color="primary" block size="large" :loading="busy">Sign in</v-btn>
        <v-btn variant="text" block class="mt-2" @click="reset">Forgot password?</v-btn>
      </v-form>
    </v-card>
  </v-container>
</template>

<style scoped>
.login-mark {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
}
</style>
