<script setup lang="ts">
import SelectAll from '@/components/SelectAll.vue'
import { useSaved } from '@/composables/useSaved'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'
import { useLocations } from '@/stores/locations'
import { createUser, updateUser, type UserForm } from '@/services/users'
import { ROLE_LABELS, ROLES, type UserProfile } from '@/shared/types'

type Row = UserProfile & { id: string }

const auth = useAuth()
const locations = useLocations()
const users = ref<Row[]>([])
const search = useSaved('search', '')
const showInactive = useSaved('showInactive', false)
let unsub = () => {}

onMounted(() => {
  unsub = onSnapshot(query(collection(db, 'users'), orderBy('name')), (s) => {
    users.value = s.docs.map((d) => ({ id: d.id, ...(d.data() as UserProfile) }))
  })
})
onUnmounted(() => unsub())

const rows = computed(() => users.value.filter((u) => showInactive.value || u.active))
const headers = [
  { title: 'Name', key: 'name' },
  { title: 'Email', key: 'email' },
  { title: 'Designation', key: 'designation' },
  { title: 'Roles', key: 'roles', sortable: false },
  { title: 'Locations', key: 'locationIds', sortable: false },
  { title: 'Status', key: 'active' },
]
const roleItems = ROLES.map((r) => ({ title: ROLE_LABELS[r], value: r }))
const locationItems = computed(() =>
  locations.list.filter((l) => l.type !== 'scrap').map((l) => ({ title: l.name, value: l.id })),
)

// ---- create / edit dialog
const blank = (): UserForm => ({
  name: '',
  email: '',
  designation: '',
  phone: '',
  roles: [],
  locationIds: [],
  active: true,
})
const dialog = ref(false)
const editing = ref<Row | null>(null)
const form = ref<UserForm>(blank())
const password = ref('')
const error = ref('')
const saving = ref(false)
const formRef = ref<{ validate: () => Promise<{ valid: boolean }> } | null>(null)
const isSelf = computed(() => editing.value?.id === auth.user?.uid)

const required = (v: unknown) => (Array.isArray(v) ? v.length > 0 : !!v) || 'Required'
const emailRule = (v: string) => /^\S+@\S+\.\S+$/.test(v) || 'Enter a valid email'
const passwordRule = (v: string) => v.length >= 8 || 'At least 8 characters'
const managerNeedsLocation = () =>
  !form.value.roles.includes('location_manager') ||
  form.value.locationIds.length > 0 ||
  'A location manager needs at least one location'

function openCreate() {
  editing.value = null
  form.value = blank()
  password.value = ''
  error.value = ''
  dialog.value = true
}
function openEdit(u: Row) {
  editing.value = u
  const { name, email, designation, phone, roles, locationIds, active } = u
  form.value = {
    name,
    email,
    designation,
    phone,
    roles: [...roles],
    locationIds: [...locationIds],
    active,
  }
  error.value = ''
  dialog.value = true
}

async function save() {
  if (!(await formRef.value?.validate())?.valid) return
  saving.value = true
  error.value = ''
  try {
    if (editing.value) await updateUser(editing.value.id, form.value, editing.value, auth.actor())
    else await createUser(form.value, password.value, auth.actor())
    dialog.value = false
  } catch (e) {
    const code = (e as { code?: string }).code
    error.value =
      code === 'auth/email-already-in-use'
        ? 'A login with this email already exists.'
        : code === 'permission-denied'
          ? 'You do not have permission to do this.'
          : `Could not save: ${(e as Error).message}`
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <v-container fluid>
    <div class="page-head">
      <h1 class="text-h5">Users</h1>
      <v-text-field
        v-model="search"
        prepend-inner-icon="mdi-magnify"
        placeholder="Search"
        density="compact"
        hide-details
        style="max-width: 260px"
      />
      <v-switch v-model="showInactive" label="Show inactive" hide-details density="compact" />
      <v-btn color="primary" prepend-icon="mdi-account-plus" @click="openCreate">Add user</v-btn>
    </div>

    <v-data-table
      :headers="headers"
      :items="rows"
      :search="search"
      item-value="id"
      hover
      @click:row="(_: unknown, { item }: { item: Row }) => openEdit(item)"
    >
      <template #[`item.roles`]="{ item }">
        <v-chip v-for="r in item.roles" :key="r" size="small" class="mr-1">{{
          ROLE_LABELS[r]
        }}</v-chip>
      </template>
      <template #[`item.locationIds`]="{ item }">
        {{ item.locationIds.map(locations.name).join(', ') }}
      </template>
      <template #[`item.active`]="{ item }">
        <v-chip :color="item.active ? 'success' : 'grey'" size="small">
          {{ item.active ? 'Active' : 'Inactive' }}
        </v-chip>
      </template>
    </v-data-table>

    <v-dialog v-model="dialog" max-width="560" :fullscreen="$vuetify.display.xs">
      <v-card :title="editing ? `Edit ${editing.name}` : 'Add user'">
        <v-card-text>
          <v-form ref="formRef" @submit.prevent="save">
            <v-text-field v-model="form.name" label="Full name" :rules="[required]" />
            <v-text-field
              v-model="form.email"
              label="Email"
              type="email"
              :rules="[required, emailRule]"
              :disabled="!!editing"
              :hint="editing ? 'Email cannot be changed here' : ''"
              persistent-hint
            />
            <v-text-field
              v-if="!editing"
              v-model="password"
              label="Temporary password"
              :rules="[passwordRule]"
              hint="Give this to the user; they can change it with 'Forgot password'"
              persistent-hint
            />
            <v-text-field
              v-model="form.designation"
              label="Designation"
              :rules="[required]"
              class="mt-2"
            />
            <v-text-field v-model="form.phone" label="Phone" type="tel" />
            <v-select
              v-model="form.roles"
              :items="roleItems"
              label="Roles"
              multiple
              chips
              :rules="[required]"
              :disabled="isSelf"
              :hint="isSelf ? 'You cannot change your own roles' : ''"
              persistent-hint
            />
            <v-autocomplete
              v-model="form.locationIds"
              :items="locationItems"
              label="Locations"
              multiple
              chips
              closable-chips
              :rules="[managerNeedsLocation]"
              class="mt-2"
            >
              <template #prepend-item
                ><SelectAll v-model="form.locationIds" :items="locationItems"
              /></template>
            </v-autocomplete>
            <v-switch
              v-model="form.active"
              label="Active (can sign in)"
              color="primary"
              :disabled="isSelf"
              hide-details
            />
            <v-alert v-if="error" v-reveal type="error" density="compact" class="mt-2">{{
              error
            }}</v-alert>
          </v-form>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="dialog = false">Cancel</v-btn>
          <v-btn color="primary" variant="flat" :loading="saving" @click="save">Save</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-container>
</template>
