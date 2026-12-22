<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue'
import { collection, doc, onSnapshot, orderBy, query, type Unsubscribe } from 'firebase/firestore'
import { db } from '@/firebase'
import { useAuth } from '@/stores/auth'
import { useAssets } from '@/composables/useAssets'
import BillDialog from '@/components/BillDialog.vue'
import AssetDialog from '@/components/AssetDialog.vue'
import AddStockDialog from '@/components/AddStockDialog.vue'
import { decideBill, readBillFile, withdrawBill } from '@/services/bills'
import { fmtDate, fmtDateTime, fmtLKR } from '@/shared/format'
import { BILL_STATUS_LABELS, type Bill, type BillDecision } from '@/shared/types'

const props = defineProps<{ id: string }>()
const auth = useAuth()
const bill = ref<(Bill & { id: string }) | null>(null)
const decisions = ref<(BillDecision & { id: string })[]>([])
const missing = ref(false)
const { rows: assets } = useAssets(ref(undefined))
let unsubs: Unsubscribe[] = []

watch(
  () => props.id,
  (id) => {
    unsubs.forEach((u) => u())
    unsubs = [
      onSnapshot(
        doc(db, 'bills', id),
        (s) => {
          bill.value = s.exists() ? { id: s.id, ...(s.data() as Bill) } : null
          missing.value = !s.exists()
        },
        () => (missing.value = true),
      ),
      onSnapshot(
        query(collection(db, 'bills', id, 'decisions'), orderBy('at')),
        (s) =>
          (decisions.value = s.docs
            .map((d) => ({ id: d.id, ...(d.data() as BillDecision) }))
            .filter((d) => d.at)),
        () => (decisions.value = []),
      ),
    ]
  },
  { immediate: true },
)
onScopeDispose(() => {
  unsubs.forEach((u) => u())
  if (fileUrl.value) URL.revokeObjectURL(fileUrl.value)
})

// ---- file preview
const fileUrl = ref('')
const fileError = ref('')
const fileKey = computed(() =>
  bill.value?.file ? `${bill.value.id}:${bill.value.updatedAt?.toDate().getTime()}` : '',
)
watch(fileKey, async (k) => {
  if (fileUrl.value) URL.revokeObjectURL(fileUrl.value)
  fileUrl.value = ''
  fileError.value = ''
  if (!k || !bill.value?.file) return
  try {
    fileUrl.value = URL.createObjectURL(await readBillFile(bill.value.id, bill.value.file))
  } catch (e) {
    fileError.value = (e as Error).message
  }
})
const isPdf = computed(() => bill.value?.file?.type === 'application/pdf')

// ---- who may do what
const mine = computed(() => bill.value?.createdBy.id === auth.user?.uid)
const editable = computed(
  () =>
    mine.value &&
    auth.hasRole('admin') &&
    ['pending_approval', 'rejected'].includes(bill.value!.status),
)
const canDecide = computed(
  () => auth.hasRole('approver') && bill.value?.status === 'pending_approval',
)
const fromBill = computed(() =>
  bill.value
    ? {
        id: bill.value.id,
        supplierId: bill.value.supplierId,
        supplierName: bill.value.supplierName,
        billDate: bill.value.billDate,
      }
    : undefined,
)
const linkedAssets = computed(() =>
  (bill.value?.linkedAssetIds ?? []).map(
    (id) =>
      assets.value.find((a) => a.id === id) ?? { id, assetTag: id, name: '', locationName: '' },
  ),
)

const editDialog = ref(false)
const assetDialog = ref(false)
const stockDialog = ref(false)
const decideDialog = ref<'approved' | 'rejected' | null>(null)
const note = ref('')
const error = ref('')
const busy = ref(false)

async function decide() {
  error.value = ''
  busy.value = true
  try {
    await decideBill(bill.value!.id, decideDialog.value!, note.value, auth.approver())
    decideDialog.value = null
    note.value = ''
  } catch (e) {
    error.value =
      (e as { code?: string }).code === 'permission-denied'
        ? 'Only approvers can do this.'
        : (e as Error).message
  } finally {
    busy.value = false
  }
}
async function withdraw() {
  if (!confirm(`Withdraw ${bill.value!.billNo}? It stays on record as withdrawn.`)) return
  await withdrawBill(bill.value!, auth.actor()).catch((e) => (error.value = (e as Error).message))
}
const who = (b: { name: string; designation: string }) =>
  b.designation ? `${b.name} (${b.designation})` : b.name
</script>

<template>
  <v-container fluid>
    <v-btn variant="text" prepend-icon="mdi-arrow-left" to="/bills" class="mb-2">Bills</v-btn>
    <v-alert v-if="missing" type="info" variant="tonal"
      >Bill not found, or you cannot see it.</v-alert
    >
    <template v-else-if="bill && bill.createdAt">
      <div class="d-flex flex-wrap align-center ga-2 mb-4">
        <h1 class="text-h5">{{ bill.billNo }}</h1>
        <v-chip
          :color="
            {
              pending_approval: 'orange',
              approved: 'success',
              rejected: 'error',
              withdrawn: 'grey',
            }[bill.status]
          "
        >
          {{ BILL_STATUS_LABELS[bill.status] }}
        </v-chip>
        <v-spacer />
        <template v-if="canDecide">
          <v-btn color="success" prepend-icon="mdi-check" @click="decideDialog = 'approved'"
            >Approve</v-btn
          >
          <v-btn
            color="error"
            variant="outlined"
            prepend-icon="mdi-close"
            @click="decideDialog = 'rejected'"
            >Reject</v-btn
          >
        </template>
        <template v-if="editable">
          <v-btn prepend-icon="mdi-pencil" @click="editDialog = true">
            {{ bill.status === 'rejected' ? 'Fix and resubmit' : 'Edit' }}
          </v-btn>
          <v-btn variant="text" color="error" @click="withdraw">Withdraw</v-btn>
        </template>
      </div>
      <v-alert
        v-if="bill.status === 'rejected' && bill.rejection"
        type="error"
        variant="tonal"
        class="mb-4"
      >
        Rejected by {{ who(bill.rejection.by) }} on {{ fmtDateTime(bill.rejection.at.toDate()) }}:
        {{ bill.rejection.reason }}
      </v-alert>
      <v-alert
        v-if="bill.status === 'approved' && bill.approval"
        type="success"
        variant="tonal"
        class="mb-4"
      >
        Approved by {{ who(bill.approval.by) }} on {{ fmtDateTime(bill.approval.at.toDate())
        }}<template v-if="bill.approval.note">: {{ bill.approval.note }}</template>
      </v-alert>
      <v-alert v-if="error" v-reveal type="error" density="compact" class="mb-4">{{
        error
      }}</v-alert>

      <v-row>
        <v-col cols="12" md="7">
          <v-card variant="outlined" min-height="400">
            <v-card-text v-if="!bill.file" class="text-medium-emphasis"
              >No file attached.</v-card-text
            >
            <v-alert v-else-if="fileError" type="warning" variant="tonal">{{ fileError }}</v-alert>
            <v-progress-linear v-else-if="!fileUrl" indeterminate />
            <iframe
              v-else-if="isPdf"
              :src="fileUrl"
              title="Bill"
              style="width: 100%; height: 75vh; border: 0"
            />
            <v-img v-else :src="fileUrl" max-height="75vh" contain />
            <v-card-actions v-if="fileUrl">
              <v-btn
                :href="fileUrl"
                :download="bill.file?.name"
                prepend-icon="mdi-download"
                size="small"
                >Download</v-btn
              >
            </v-card-actions>
          </v-card>
        </v-col>
        <v-col cols="12" md="5">
          <v-card variant="outlined">
            <v-table density="compact">
              <tbody>
                <tr>
                  <th>Supplier</th>
                  <td>
                    <router-link :to="`/suppliers/${bill.supplierId}`">{{
                      bill.supplierName
                    }}</router-link>
                  </td>
                </tr>
                <tr>
                  <th>Supplier's bill no</th>
                  <td>{{ bill.supplierBillNo }}</td>
                </tr>
                <tr>
                  <th>Bill date</th>
                  <td>{{ fmtDate(new Date(bill.billDate + 'T00:00:00+05:30')) }}</td>
                </tr>
                <tr>
                  <th>Amount</th>
                  <td>{{ fmtLKR(bill.amount) }}</td>
                </tr>
                <tr v-if="bill.narration">
                  <th>Narration</th>
                  <td>{{ bill.narration }}</td>
                </tr>
                <tr>
                  <th>Uploaded</th>
                  <td>{{ fmtDateTime(bill.createdAt.toDate()) }} by {{ bill.createdBy.name }}</td>
                </tr>
              </tbody>
            </v-table>
          </v-card>
          <v-card title="Items on this bill" variant="outlined" class="mt-4">
            <template v-if="editable" #append>
              <v-btn size="small" prepend-icon="mdi-plus" @click="assetDialog = true"
                >Equipment</v-btn
              >
              <v-btn size="small" prepend-icon="mdi-plus" class="ml-1" @click="stockDialog = true"
                >Stock</v-btn
              >
            </template>
            <v-list density="compact">
              <v-list-item
                v-for="a in linkedAssets"
                :key="a.id"
                :to="`/equipment/${a.id}`"
                :title="`${a.assetTag} ${a.name}`"
                :subtitle="a.locationName"
                prepend-icon="mdi-weight-lifter"
              />
              <v-list-item
                v-for="l in bill.linkedStockLines"
                :key="l.categoryId + l.locationId"
                :to="`/stock/categories/${l.categoryId}`"
                :title="`${l.quantity} x ${l.label}`"
                :subtitle="l.locationName"
                prepend-icon="mdi-dumbbell"
              />
              <v-list-item
                v-if="!linkedAssets.length && !bill.linkedStockLines.length"
                class="text-medium-emphasis"
              >
                No items linked.
              </v-list-item>
            </v-list>
          </v-card>
          <v-card v-if="decisions.length" title="Decisions" variant="outlined" class="mt-4">
            <v-list density="compact">
              <v-list-item
                v-for="d in decisions"
                :key="d.id"
                :title="`${d.status === 'approved' ? 'Approved' : 'Rejected'} by ${who(d.by)}`"
                :subtitle="`${fmtDateTime(d.at.toDate())}${d.note ? ' · ' + d.note : ''}`"
              />
            </v-list>
          </v-card>
        </v-col>
      </v-row>

      <BillDialog v-model="editDialog" :bill="bill" />
      <AssetDialog v-model="assetDialog" :asset="null" :from-bill="fromBill" />
      <AddStockDialog v-model="stockDialog" :from-bill="fromBill" />
      <v-dialog
        :model-value="!!decideDialog"
        max-width="480"
        @update:model-value="decideDialog = null"
      >
        <v-card
          :title="decideDialog === 'approved' ? `Approve ${bill.billNo}` : `Reject ${bill.billNo}`"
        >
          <v-card-text>
            <p class="mb-2">
              {{ fmtLKR(bill.amount) }} to {{ bill.supplierName }}. Recorded as
              <strong
                >{{ auth.profile?.name
                }}<template v-if="auth.profile?.designation">
                  ({{ auth.profile.designation }})</template
                ></strong
              >.
            </p>
            <v-textarea
              v-model="note"
              :label="decideDialog === 'approved' ? 'Note (optional)' : 'Reason (required)'"
              rows="2"
              auto-grow
            />
            <v-alert v-if="error" v-reveal type="error" density="compact">{{ error }}</v-alert>
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn @click="decideDialog = null">Back</v-btn>
            <v-btn
              :color="decideDialog === 'approved' ? 'success' : 'error'"
              variant="flat"
              :loading="busy"
              @click="decide"
            >
              {{ decideDialog === 'approved' ? 'Approve' : 'Reject' }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>
    </template>
    <v-progress-linear v-else indeterminate />
  </v-container>
</template>
