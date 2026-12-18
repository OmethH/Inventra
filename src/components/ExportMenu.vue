<script setup lang="ts">
import { downloadCsv, downloadXlsx, exportName, printTable, type Cell } from '@/lib/sheets'

/** Export button: `rows` (header row first) is built only when clicked, from what is on screen. */
const props = defineProps<{ name: string; rows: () => Cell[][] }>()
const xlsx = () =>
  downloadXlsx(`${exportName(props.name)}.xlsx`, [{ name: props.name, rows: props.rows() }])
const csv = () => downloadCsv(`${exportName(props.name)}.csv`, props.rows())
const pdf = () => printTable(props.name.replace(/-/g, ' '), props.rows())
</script>

<template>
  <v-menu>
    <template #activator="{ props: a }">
      <v-btn v-bind="a" variant="tonal" prepend-icon="mdi-download">Export</v-btn>
    </template>
    <v-list density="compact">
      <v-list-item title="Excel (.xlsx)" prepend-icon="mdi-microsoft-excel" @click="xlsx" />
      <v-list-item title="CSV" prepend-icon="mdi-file-delimited" @click="csv" />
      <v-list-item title="PDF (print)" prepend-icon="mdi-file-pdf-box" @click="pdf" />
    </v-list>
  </v-menu>
</template>
