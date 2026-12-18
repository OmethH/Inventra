<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAuth } from '@/stores/auth'
import { useSuppliers } from '@/stores/suppliers'
import { useAssets } from '@/composables/useAssets'
import { useBills } from '@/composables/useApprovals'
import SupplierDialog from '@/components/SupplierDialog.vue'
import BillsTable from '@/components/BillsTable.vue'
import BillDialog from '@/components/BillDialog.vue'
import { useJobs } from '@/composables/useJobs'
import { ageDays } from '@/services/jobs'
import { fmtDate, fmtLKR } from '@/shared/format'
import { ASSET_STATUS_LABELS, JOB_STATUS_LABELS, SUPPLY_LABELS } from '@/shared/types'

const props = defineProps<{ id: string }>()
const auth = useAuth()
const suppliers = useSuppliers()
const supplier = computed(() => suppliers.byId[props.id])
const tab = ref('details')
const editDialog = ref(false)
const billDialog = ref(false)
const { rows: assets } = useAssets(ref(undefined))
const supplied = computed(() => assets.value.filter((a) => a.supplierId === props.id))
const { rows: bills } = useBills(computed(() => ({ supplierId: props.id })))
const stockLines = computed(() =>
  bills.value
    .filter((b) => b.status === 'approved')
    .flatMap((b) =>
      b.linkedStockLines.map((l) => ({
        ...l,
        billNo: b.billNo,
        billId: b.id,
        billDate: b.billDate,
      })),
    ),
)
const { rows: jobs } = useJobs(computed(() => ({ supplierId: props.id })))
const spend = computed(() =>
  bills.value.filter((b) => b.status === 'approved').reduce((s, b) => s + b.amount, 0),
)
</script>

<template>
  <v-container fluid>
    <v-btn variant="text" prepend-icon="mdi-arrow-left" to="/suppliers" class="mb-2"
      >Suppliers</v-btn
    >
    <v-progress-linear v-if="!supplier && !suppliers.list.length" indeterminate />
    <v-alert v-else-if="!supplier" type="info" variant="tonal">Supplier not found.</v-alert>
    <template v-else>
      <div class="d-flex flex-wrap align-center ga-2 mb-4">
        <h1 class="text-h5">{{ supplier.name }}</h1>
        <v-chip v-if="!supplier.active">Inactive</v-chip>
        <v-spacer />
        <template v-if="auth.hasRole('admin')">
          <v-btn color="primary" prepend-icon="mdi-upload" @click="billDialog = true"
            >Upload bill</v-btn
          >
          <v-btn prepend-icon="mdi-pencil" @click="editDialog = true">Edit</v-btn>
        </template>
      </div>
      <v-tabs v-model="tab" show-arrows>
        <v-tab value="details">Details</v-tab>
        <v-tab value="bills">Bills ({{ bills.length }})</v-tab>
        <v-tab value="items">Items supplied</v-tab>
        <v-tab value="jobs">Repair jobs ({{ jobs.length }})</v-tab>
      </v-tabs>
      <v-window v-model="tab" class="mt-4">
        <v-window-item value="details">
          <v-card variant="outlined" max-width="700">
            <v-table density="compact">
              <tbody>
                <tr>
                  <th>Contact person</th>
                  <td>{{ supplier.contactPerson || '—' }}</td>
                </tr>
                <tr>
                  <th>Phone</th>
                  <td>
                    <a v-if="supplier.phone" :href="`tel:${supplier.phone}`">{{
                      supplier.phone
                    }}</a><span v-else>—</span>
                  </td>
                </tr>
                <tr>
                  <th>Email</th>
                  <td>
                    <a v-if="supplier.email" :href="`mailto:${supplier.email}`">{{
                      supplier.email
                    }}</a><span v-else>—</span>
                  </td>
                </tr>
                <tr>
                  <th>Address</th>
                  <td style="white-space: pre-wrap">{{ supplier.address || '—' }}</td>
                </tr>
                <tr>
                  <th>Supplies</th>
                  <td>{{ supplier.supplies.map((k) => SUPPLY_LABELS[k]).join(', ') || '—' }}</td>
                </tr>
                <tr>
                  <th>Approved spend</th>
                  <td>{{ fmtLKR(spend) }}</td>
                </tr>
                <tr v-if="supplier.notes">
                  <th>Notes</th>
                  <td style="white-space: pre-wrap">{{ supplier.notes }}</td>
                </tr>
              </tbody>
            </v-table>
          </v-card>
        </v-window-item>
        <v-window-item value="bills"><BillsTable :supplier-id="id" /></v-window-item>
        <v-window-item value="items">
          <div class="text-subtitle-1 mb-2">Equipment</div>
          <v-list v-if="supplied.length" density="compact">
            <v-list-item
              v-for="a in supplied"
              :key="a.id"
              :to="`/equipment/${a.id}`"
              :title="`${a.assetTag} ${a.name}`"
              :subtitle="`${a.locationName} · ${ASSET_STATUS_LABELS[a.status]}${a.purchaseDate ? ' · bought ' + a.purchaseDate : ''}`"
            />
          </v-list>
          <p v-else class="text-medium-emphasis">No equipment from this supplier.</p>
          <div class="text-subtitle-1 mt-4 mb-2">Stock (from approved bills)</div>
          <v-list v-if="stockLines.length" density="compact">
            <v-list-item
              v-for="l in stockLines"
              :key="l.billId + l.categoryId + l.locationId"
              :to="`/bills/${l.billId}`"
              :title="`${l.quantity} x ${l.label}`"
              :subtitle="`${l.locationName} · ${l.billNo} · ${fmtDate(new Date(l.billDate + 'T00:00:00+05:30'))}`"
            />
          </v-list>
          <p v-else class="text-medium-emphasis">No stock on approved bills from this supplier.</p>
        </v-window-item>
        <v-window-item value="jobs">
          <v-list v-if="jobs.length" density="compact">
            <v-list-item
              v-for="j in jobs"
              :key="j.id"
              :to="`/jobs/${j.id}`"
              :title="`${j.jobNo} · ${j.itemLabel}`"
              :subtitle="`${j.locationName} · ${JOB_STATUS_LABELS[j.status]} · ${ageDays(j)} days${j.cost != null ? ' · ' + fmtLKR(j.cost) : ''}`"
            />
          </v-list>
          <p v-else class="text-medium-emphasis">No repair jobs assigned to this supplier.</p>
        </v-window-item>
      </v-window>
      <SupplierDialog v-model="editDialog" :supplier="supplier" />
      <BillDialog v-model="billDialog" :bill="null" :preset-supplier-id="id" />
    </template>
  </v-container>
</template>
