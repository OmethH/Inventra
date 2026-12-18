<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'
import { myAudience } from '@/services/notify'
import { fmtDateTime } from '@/shared/format'
import type { AppNotification } from '@/shared/types'

const auth = useAuth()
const router = useRouter()
const items = ref<(AppNotification & { id: string })[]>([])
const readIds = ref<string[]>([])
const allReadAt = ref<Timestamp | null>(null)
let unsubs: Unsubscribe[] = []

watch(
  () => [auth.user?.uid, auth.profile?.active, auth.roles.join(), auth.locationIds.join()] as const,
  ([uid, active]) => {
    unsubs.forEach((u) => u())
    unsubs = []
    items.value = []
    if (!uid || !active) return
    const keys = myAudience(uid, auth.roles, auth.locationIds).slice(0, 30)
    unsubs = [
      onSnapshot(
        query(
          collection(db, 'notifications'),
          where('audience', 'array-contains-any', keys),
          orderBy('createdAt', 'desc'),
          limit(30),
        ),
        (s) =>
          (items.value = s.docs
            .map((d) => ({ id: d.id, ...(d.data() as AppNotification) }))
            .filter((n) => n.createdAt)),
        () => (items.value = []),
      ),
      onSnapshot(
        doc(db, 'users', uid, 'private', 'notifications'),
        (s) => {
          readIds.value = (s.data()?.readIds as string[]) ?? []
          allReadAt.value = (s.data()?.allReadAt as Timestamp) ?? null
        },
        () => {},
      ),
    ]
  },
  { immediate: true },
)
onScopeDispose(() => unsubs.forEach((u) => u()))

const isUnread = (n: AppNotification & { id: string }) =>
  !readIds.value.includes(n.id) &&
  (!allReadAt.value || n.createdAt.toDate().getTime() > allReadAt.value.toMillis())
const unread = computed(() => items.value.filter(isUnread).length)
const stateRef = () => doc(db, 'users', auth.user!.uid, 'private', 'notifications')

async function open(n: AppNotification & { id: string }) {
  if (isUnread(n))
    await setDoc(stateRef(), {
      readIds: [...readIds.value, n.id].slice(-200),
      allReadAt: allReadAt.value,
    }).catch(() => {})
  router.push(n.link)
}
const markAll = () =>
  setDoc(stateRef(), { readIds: [], allReadAt: serverTimestamp() }).catch(() => {})
</script>

<template>
  <v-menu :close-on-content-click="false" max-width="420">
    <template #activator="{ props }">
      <v-btn v-bind="props" icon title="Notifications">
        <v-badge v-if="unread" :content="unread" color="error"><v-icon icon="mdi-bell" /></v-badge>
        <v-icon v-else icon="mdi-bell-outline" />
      </v-btn>
    </template>
    <v-card>
      <v-card-title class="d-flex align-center">
        Notifications
        <v-spacer />
        <v-btn v-if="unread" size="small" variant="text" @click="markAll">Mark all read</v-btn>
      </v-card-title>
      <v-list v-if="items.length" density="compact" max-height="70vh" class="overflow-y-auto">
        <v-list-item
          v-for="n in items"
          :key="n.id"
          :class="{ 'bg-blue-lighten-5': isUnread(n) }"
          lines="three"
          @click="open(n)"
        >
          <v-list-item-title class="text-wrap">{{ n.title }}</v-list-item-title>
          <v-list-item-subtitle>{{ n.body }}</v-list-item-subtitle>
          <div class="text-caption text-medium-emphasis">
            {{ fmtDateTime(n.createdAt.toDate()) }} · {{ n.createdBy.name }}
          </div>
        </v-list-item>
      </v-list>
      <v-card-text v-else class="text-medium-emphasis">Nothing yet.</v-card-text>
    </v-card>
  </v-menu>
</template>
