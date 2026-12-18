<script setup lang="ts">
import { ref } from 'vue'
import { useAuth } from '@/stores/auth'
import BillsTable from '@/components/BillsTable.vue'
import BillDialog from '@/components/BillDialog.vue'

const auth = useAuth()
const dialog = ref(false)
</script>

<template>
  <v-container fluid>
    <div class="d-flex align-center mb-4">
      <h1 class="text-h5 mr-auto">Bills</h1>
      <v-btn
        v-if="auth.hasRole('admin')"
        color="primary"
        prepend-icon="mdi-upload"
        @click="dialog = true"
      >
        Upload bill
      </v-btn>
    </div>
    <BillsTable />
    <BillDialog v-model="dialog" :bill="null" />
  </v-container>
</template>
