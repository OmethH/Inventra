<script setup lang="ts">
import { useAuth } from '@/stores/auth'
const auth = useAuth()
</script>

<template>
  <v-container>
    <h1 class="text-h5 mb-2">Welcome, {{ auth.displayName }}</h1>
    <p class="text-medium-emphasis">Use the menu to manage equipment, stock and transfers.</p>
  </v-container>
</template>
