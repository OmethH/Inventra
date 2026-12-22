<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useAuth } from '@/stores/auth'
import { useCatalog, type CategoryRow, type ItemTypeRow } from '@/stores/catalog'
import { isValidCode } from '@/lib/codes'
import {
  createCategory,
  createItemType,
  isDuplicateCategory,
  nextSortOrder,
  swapCategories,
  updateCategory,
  updateItemType,
  type ItemTypeForm,
} from '@/services/itemTypes'

const props = defineProps<{ itemType: ItemTypeRow | null }>() // null = create
const open = defineModel<boolean>({ required: true })
const auth = useAuth()
const catalog = useCatalog()
const canEdit = computed(() => auth.hasRole('super_admin'))

const modes = [
  { title: 'Quantity (counted per category, e.g. dumbbells by weight)', value: 'quantity' },
  { title: 'Individual (one record per unit, e.g. treadmills)', value: 'individual' },
]
const blank = (): ItemTypeForm => ({
  name: '',
  code: '',
  trackingMode: 'quantity',
  description: '',
  active: true,
})
const form = ref<ItemTypeForm>(blank())
const formRef = ref<{ validate: () => Promise<{ valid: boolean }> } | null>(null)
const error = ref('')
const saving = ref(false)

watch(open, (o) => {
  if (!o) return
  error.value = ''
  newCategory.value = ''
  const t = props.itemType
  form.value = t
    ? {
        name: t.name,
        code: t.code,
        trackingMode: t.trackingMode,
        description: t.description,
        active: t.active,
      }
    : blank()
})

const required = (v: string) => !!v?.trim() || 'Required'
const codeRule = (v: string) => isValidCode(v) || 'Up to 10 letters or digits, no spaces'
const fail = (e: unknown) =>
  (error.value =
    (e as { code?: string }).code === 'permission-denied'
      ? 'You do not have permission to do this.'
      : (e as Error).message)

async function save() {
  if (!(await formRef.value?.validate())?.valid) return
  saving.value = true
  error.value = ''
  try {
    if (props.itemType) {
      const { code: _code, ...rest } = form.value
      await updateItemType(props.itemType.id, rest, auth.actor())
    } else await createItemType(form.value, auth.actor())
    open.value = false
  } catch (e) {
    fail(e)
  } finally {
    saving.value = false
  }
}

// ---- categories (existing quantity types only; saved immediately)
const cats = computed(() => (props.itemType ? catalog.categoriesOf(props.itemType.id) : []))
const showCategories = computed(() => props.itemType?.trackingMode === 'quantity')
const newCategory = ref('')
const renaming = ref<{ id: string; name: string } | null>(null)

async function addCategory() {
  const name = newCategory.value.trim()
  if (!name || !props.itemType) return
  if (isDuplicateCategory(cats.value, name)) return (error.value = `"${name}" already exists.`)
  error.value = ''
  try {
    await createCategory(props.itemType.id, name, nextSortOrder(cats.value), auth.actor())
    newCategory.value = ''
  } catch (e) {
    fail(e)
  }
}
async function saveRename(c: CategoryRow) {
  const name = renaming.value?.name.trim() ?? ''
  if (!name) return
  if (isDuplicateCategory(cats.value, name, c.id))
    return (error.value = `"${name}" already exists.`)
  try {
    await updateCategory(c.id, { name, active: c.active }, auth.actor())
    renaming.value = null
    error.value = ''
  } catch (e) {
    fail(e)
  }
}
const toggleActive = (c: CategoryRow) =>
  updateCategory(c.id, { name: c.name, active: !c.active }, auth.actor()).catch(fail)
const move = (i: number, by: -1 | 1) =>
  swapCategories(cats.value[i], cats.value[i + by], auth.actor()).catch(fail)
</script>

<template>
  <v-dialog v-model="open" max-width="640" :fullscreen="$vuetify.display.xs" scrollable>
    <v-card :title="itemType ? itemType.name : 'Add item type'">
      <v-card-text>
        <v-form ref="formRef" :disabled="!canEdit" @submit.prevent="save">
          <v-text-field v-model="form.name" label="Name" :rules="[required]" />
          <v-text-field
            v-model="form.code"
            label="Code"
            :rules="[codeRule]"
            :disabled="!!itemType"
            :hint="
              itemType
                ? 'Code cannot be changed: it is part of asset tags'
                : 'Used in asset tags, e.g. TM gives PW-TM-0001'
            "
            persistent-hint
          />
          <v-select
            v-model="form.trackingMode"
            :items="modes"
            label="Tracking mode"
            class="mt-2"
            :disabled="itemType?.inUse"
            :hint="itemType?.inUse ? 'Locked: stock or equipment of this type already exists' : ''"
            persistent-hint
          />
          <v-textarea
            v-model="form.description"
            label="Description"
            rows="2"
            auto-grow
            class="mt-2"
          />
          <v-switch v-model="form.active" label="Active" color="primary" hide-details />
        </v-form>

        <template v-if="showCategories">
          <v-divider class="my-4" />
          <div class="text-subtitle-1 mb-2">Categories</div>
          <v-list density="compact" class="py-0">
            <v-list-item v-for="(c, i) in cats" :key="c.id" :class="{ 'text-disabled': !c.active }">
              <v-text-field
                v-if="renaming?.id === c.id"
                v-model="renaming.name"
                density="compact"
                hide-details
                autofocus
                @keyup.enter="saveRename(c)"
                @keyup.esc="renaming = null"
              />
              <template v-else>
                {{ c.name }}<span v-if="!c.active" class="text-caption"> (inactive)</span>
              </template>
              <template v-if="canEdit" #append>
                <template v-if="renaming?.id === c.id">
                  <v-btn
                    icon="mdi-check"
                    size="small"
                    variant="text"
                    title="Save"
                    @click="saveRename(c)"
                  />
                  <v-btn
                    icon="mdi-close"
                    size="small"
                    variant="text"
                    title="Cancel"
                    @click="renaming = null"
                  />
                </template>
                <template v-else>
                  <v-btn
                    icon="mdi-arrow-up"
                    size="small"
                    variant="text"
                    title="Move up"
                    :disabled="i === 0"
                    @click="move(i, -1)"
                  />
                  <v-btn
                    icon="mdi-arrow-down"
                    size="small"
                    variant="text"
                    title="Move down"
                    :disabled="i === cats.length - 1"
                    @click="move(i, 1)"
                  />
                  <v-btn
                    icon="mdi-pencil"
                    size="small"
                    variant="text"
                    title="Rename"
                    @click="renaming = { id: c.id, name: c.name }"
                  />
                  <v-btn
                    :icon="c.active ? 'mdi-eye-off' : 'mdi-eye'"
                    size="small"
                    variant="text"
                    :title="c.active ? 'Deactivate' : 'Activate'"
                    @click="toggleActive(c)"
                  />
                </template>
              </template>
            </v-list-item>
            <v-list-item v-if="!cats.length" class="text-medium-emphasis"
              >No categories yet.</v-list-item
            >
          </v-list>
          <v-text-field
            v-if="canEdit"
            v-model="newCategory"
            label="New category, e.g. 12 kg or 1.2 m x 2 m"
            density="compact"
            class="mt-2"
            append-inner-icon="mdi-plus"
            @click:append-inner="addCategory"
            @keyup.enter="addCategory"
          />
        </template>
        <div
          v-else-if="!itemType && form.trackingMode === 'quantity'"
          class="text-medium-emphasis mt-2"
        >
          Save the type first, then add its categories.
        </div>

        <v-alert v-if="error" v-reveal type="error" density="compact" class="mt-2">{{
          error
        }}</v-alert>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="open = false">{{ canEdit ? 'Cancel' : 'Close' }}</v-btn>
        <v-btn v-if="canEdit" color="primary" variant="flat" :loading="saving" @click="save"
          >Save</v-btn
        >
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
