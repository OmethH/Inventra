<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAuth } from '@/stores/auth'
import JobsTable from '@/components/JobsTable.vue'
import ReportProblemDialog from '@/components/ReportProblemDialog.vue'

const auth = useAuth()
const dialog = ref(false)
const canReport = computed(() => auth.hasRole('admin', 'location_manager'))
const onlyTech = computed(() => !auth.hasRole('admin', 'approver', 'location_manager'))
</script>

<template>
  <v-container fluid>
    <div class="d-flex align-center flex-wrap ga-2 mb-4">
      <h1 class="text-h5 mr-auto">{{ onlyTech ? 'My jobs' : 'Repair jobs' }}</h1>
      <v-btn
        v-if="canReport"
        color="primary"
        prepend-icon="mdi-alert-circle-outline"
        @click="dialog = true"
      >
        Report a problem
      </v-btn>
    </div>
    <JobsTable />
    <ReportProblemDialog v-model="dialog" />
  </v-container>
</template>
