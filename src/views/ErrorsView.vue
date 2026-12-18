<script setup lang="ts">
import { ref } from 'vue'
import { deleteDoc, doc, limit, orderBy, type Timestamp } from 'firebase/firestore'
import { db } from '@/firebase'
import { live } from '@/composables/useLive'
import { fmtDateTime } from '@/shared/format'

interface ErrorReport {
  message: string
  stack: string
  url: string
  userEmail: string
  userAgent: string
  version: string
  createdAt: Timestamp | null
}
const { rows, loading } = live<ErrorReport>('errors', () => [
  orderBy('createdAt', 'desc'),
  limit(100),
])
const open = ref<string | null>(null)
async function clearAll() {
  if (!confirm(`Delete these ${rows.value.length} error reports?`)) return
  await Promise.all(rows.value.map((r) => deleteDoc(doc(db, 'errors', r.id))))
}
</script>

<template>
  <div>
    <div class="d-flex align-center mb-2">
      <h1 class="text-h5">App errors</h1>
      <v-spacer />
      <v-btn v-if="rows.length" variant="text" prepend-icon="mdi-delete-sweep" @click="clearAll">
        Clear
      </v-btn>
    </div>
    <p class="text-body-2 mb-4">
      Unexpected errors users hit in the app, newest first (last 100). Open one to see its details
      for the developer.
    </p>
    <v-progress-linear v-if="loading" indeterminate />
    <v-list v-else-if="rows.length" lines="two">
      <template v-for="r in rows" :key="r.id">
        <v-list-item
          :title="r.message"
          :subtitle="`${fmtDateTime(r.createdAt!.toDate())} · ${r.userEmail} · ${r.url} · ${r.version}`"
          @click="open = open === r.id ? null : r.id"
        />
        <pre v-if="open === r.id" class="text-caption pa-3 bg-grey-lighten-4 overflow-auto">{{
          r.stack + '\n\n' + r.userAgent
        }}</pre>
      </template>
    </v-list>
    <v-empty-state v-else icon="mdi-check-circle-outline" title="No errors reported" />
  </div>
</template>
