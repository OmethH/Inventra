<script setup lang="ts">
import SelectAll from '@/components/SelectAll.vue'
import { onMounted, ref } from 'vue'
import { doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'
import { EVENT_LABELS, RECIPIENT_LABELS, loadSettings } from '@/services/notify'
import type { NotificationSettings, NotifyEvent, NotifyRecipient } from '@/shared/types'

const auth = useAuth()
const settings = ref<NotificationSettings | null>(null)
const emails = ref<Record<string, string>>({})
const saving = ref(false)
const message = ref('')
const error = ref('')
const recipients = Object.entries(RECIPIENT_LABELS) as [NotifyRecipient, string][]
const events = Object.entries(EVENT_LABELS) as [NotifyEvent, string][]
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

onMounted(async () => {
  settings.value = await loadSettings()
  emails.value = Object.fromEntries(
    events.map(([e]) => [e, settings.value!.events[e].emails.join(', ')]),
  )
})

async function save() {
  error.value = ''
  message.value = ''
  const s = settings.value!
  for (const [e, label] of events) {
    const list = emails.value[e]
      .split(/[,;\s]+/)
      .map((x) => x.trim())
      .filter(Boolean)
    const bad = list.find((x) => !EMAIL.test(x))
    if (bad) return (error.value = `${label}: "${bad}" is not an email address.`)
    s.events[e].emails = list
  }
  saving.value = true
  try {
    await setDoc(doc(db, 'settings', 'notifications'), {
      events: s.events,
      updatedBy: auth.actor(),
      updatedAt: serverTimestamp(),
    })
    message.value = 'Saved.'
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <v-container fluid style="max-width: 900px">
    <h1 class="text-h5 mb-2">Notifications</h1>
    <p class="text-medium-emphasis mb-4">
      Who is notified of each event. They see it under the bell and, once email is set up, also get
      it by email from inventra@powerworldgyms.com (the person who did it is not emailed). Extra
      addresses receive the email too, for example a shared finance inbox.
    </p>
    <v-progress-linear v-if="!settings" indeterminate />
    <template v-else>
      <v-card v-for="[e, label] in events" :key="e" :title="label" variant="outlined" class="mb-4">
        <v-card-text>
          <div class="d-flex flex-wrap ga-4">
            <SelectAll
              v-model="settings.events[e].recipients"
              :items="recipients.map(([r]) => r)"
              checkbox
            />
            <v-checkbox
              v-for="[r, rl] in recipients"
              :key="r"
              v-model="settings.events[e].recipients"
              :value="r"
              :label="rl"
              hide-details
              density="compact"
            />
          </div>
          <v-text-field
            v-model="emails[e]"
            label="Extra email addresses (for the future email channel)"
            placeholder="ops@example.com, owner@example.com"
            density="compact"
            class="mt-2"
          />
        </v-card-text>
      </v-card>
      <v-alert v-if="error" v-reveal type="error" density="compact" class="mb-2">{{
        error
      }}</v-alert>
      <v-alert v-if="message" type="success" density="compact" class="mb-2">{{ message }}</v-alert>
      <v-btn color="primary" :loading="saving" @click="save">Save</v-btn>
    </template>
  </v-container>
</template>
