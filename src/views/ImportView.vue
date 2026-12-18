<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAuth } from '@/stores/auth'
import { useCatalog } from '@/stores/catalog'
import { useLocations } from '@/stores/locations'
import { useSuppliers } from '@/stores/suppliers'
import { downloadXlsx, readSpreadsheet } from '@/lib/sheets'
import {
  runImport,
  templateSheets,
  validateWorkbook,
  type ImportContext,
  type ImportRow,
} from '@/services/importer'
import { fmtLKR } from '@/shared/format'

const auth = useAuth()
const catalog = useCatalog()
const locations = useLocations()
const suppliers = useSuppliers()

const ctx = computed<ImportContext>(() => ({
  types: catalog.types,
  locations: locations.list,
  categories: catalog.categories,
  suppliers: suppliers.list,
}))
const fileName = ref('')
const rows = ref<ImportRow[]>([])
const readError = ref('')
const reading = ref(false)
const importing = ref(false)
const progress = ref(0)
const result = ref<{
  imported: number
  failed: { rowNo: number; kind: string; error: string }[]
} | null>(null)

const valid = computed(() => rows.value.filter((r) => !r.errors.length))
const invalid = computed(() => rows.value.filter((r) => r.errors.length))
const tab = ref<'equipment' | 'stock'>('equipment')
const shown = computed(() => rows.value.filter((r) => r.kind === tab.value))

async function onFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  fileName.value = file.name
  readError.value = ''
  result.value = null
  reading.value = true
  try {
    rows.value = validateWorkbook(await readSpreadsheet(file), ctx.value)
    if (!rows.value.length)
      readError.value = 'No Equipment or Stock rows found. Use the template headers.'
    tab.value = rows.value.some((r) => r.kind === 'equipment') ? 'equipment' : 'stock'
  } catch (err) {
    readError.value = `Could not read the file: ${(err as Error).message}`
    rows.value = []
  } finally {
    reading.value = false
  }
}

async function confirmImport() {
  if (!confirm(`Import ${valid.value.length} rows? Rows with errors are skipped.`)) return
  importing.value = true
  progress.value = 0
  result.value = await runImport(valid.value, auth.actor(), (n) => (progress.value = n))
  importing.value = false
  rows.value = []
}
const describe = (r: ImportRow) =>
  r.kind === 'equipment'
    ? `${catalog.type(r.itemTypeId)?.name ?? '?'} · ${r.form.name}${r.form.serialNo ? ` · ${r.form.serialNo}` : ''}`
    : `${r.quantity} x ${r.label}${r.purchase.cost != null ? ` · ${fmtLKR(r.purchase.cost)}` : ''}`
</script>

<template>
  <v-container fluid style="max-width: 1100px">
    <h1 class="text-h5 mb-2">Import equipment and stock</h1>
    <p class="text-medium-emphasis mb-4">
      Fill the template's <strong>Equipment</strong> sheet (one row per machine) and
      <strong>Stock</strong> sheet (one row per location and category), or upload a CSV with the
      same headers. The <strong>Codes</strong> sheet lists the location and type codes that exist
      now. Every imported item gets an "Added to system" history entry.
    </p>
    <div class="d-flex flex-wrap ga-2 mb-4">
      <v-btn
        prepend-icon="mdi-download"
        @click="downloadXlsx('inventra-import-template.xlsx', templateSheets(ctx))"
      >
        Download template
      </v-btn>
      <v-btn
        color="primary"
        prepend-icon="mdi-upload"
        :loading="reading"
        :disabled="importing"
        @click="($refs.file as HTMLInputElement).click()"
      >
        Choose file
      </v-btn>
      <input ref="file" type="file" accept=".xlsx,.csv" hidden @change="onFile" />
      <span v-if="fileName" class="align-self-center text-medium-emphasis">{{ fileName }}</span>
    </div>

    <v-alert v-if="readError" type="error" class="mb-4">{{ readError }}</v-alert>

    <v-alert v-if="result" :type="result.failed.length ? 'warning' : 'success'" class="mb-4">
      Imported {{ result.imported }} rows.
      <template v-if="result.failed.length">
        {{ result.failed.length }} rows were rejected:
        <ul class="ml-4">
          <li v-for="f in result.failed" :key="f.kind + f.rowNo">
            {{ f.kind }} row {{ f.rowNo }}: {{ f.error }}
          </li>
        </ul>
      </template>
    </v-alert>

    <template v-if="rows.length">
      <v-alert :type="invalid.length ? 'warning' : 'info'" variant="tonal" class="mb-2">
        {{ valid.length }} rows ready to import<template v-if="invalid.length"
          >, {{ invalid.length }} with errors (fix them in the file and choose it again, or import
          the valid rows now)</template
        >.
      </v-alert>
      <v-tabs v-model="tab">
        <v-tab value="equipment"
          >Equipment ({{ rows.filter((r) => r.kind === 'equipment').length }})</v-tab
        >
        <v-tab value="stock">Stock ({{ rows.filter((r) => r.kind === 'stock').length }})</v-tab>
      </v-tabs>
      <v-table density="compact">
        <thead>
          <tr>
            <th>Row</th>
            <th>Location</th>
            <th>Item</th>
            <th>Check</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in shown" :key="r.kind + r.rowNo">
            <td>{{ r.rowNo }}</td>
            <td>{{ r.location.name || '—' }}</td>
            <td>{{ describe(r) }}</td>
            <td>
              <v-chip v-if="!r.errors.length" size="small" color="success">OK</v-chip>
              <div v-for="e in r.errors" :key="e" class="text-error text-body-2">{{ e }}</div>
            </td>
          </tr>
        </tbody>
      </v-table>
      <div class="d-flex align-center ga-4 mt-4">
        <v-btn
          color="primary"
          :disabled="!valid.length || importing"
          :loading="importing"
          @click="confirmImport"
        >
          Import {{ valid.length }} rows
        </v-btn>
        <v-progress-linear
          v-if="importing"
          :model-value="(progress / valid.length) * 100"
          height="20"
          rounded
          color="primary"
        >
          {{ progress }} / {{ valid.length }}
        </v-progress-linear>
      </div>
    </template>
  </v-container>
</template>
