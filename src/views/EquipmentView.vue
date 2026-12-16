<script setup lang="ts">
import { ref } from 'vue'
import { useAuth } from '@/stores/auth'
import EquipmentTable from '@/components/EquipmentTable.vue'
import AssetDialog from '@/components/AssetDialog.vue'

const auth = useAuth()
const dialog = ref(false)
</script>

<template>
  <v-container fluid>
    <div class="d-flex align-center mb-4">
      <h1 class="text-h5 mr-auto">Equipment</h1>
      <v-btn
        v-if="auth.hasRole('admin')"
        color="primary"
        prepend-icon="mdi-plus"
        @click="dialog = true"
      >
        Add equipment
      </v-btn>
    </div>
    <EquipmentTable />
    <AssetDialog v-model="dialog" :asset="null" />
  </v-container>
</template>
