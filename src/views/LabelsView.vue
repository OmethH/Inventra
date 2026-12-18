<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import QRCode from 'qrcode'
import { useAssets } from '@/composables/useAssets'

/** Printable A4 sheet of QR labels for the chosen machines. Each QR opens the machine's page. */
const route = useRoute()
const { rows } = useAssets(ref(undefined))
const ids = computed(() =>
  String(route.query.ids ?? '')
    .split(',')
    .filter(Boolean),
)
const picked = computed(() => {
  const byId = new Map(rows.value.map((a) => [a.id, a]))
  return ids.value.map((id) => byId.get(id)).filter((a) => !!a)
})

// Common A4 label sheets (mm).
const SIZES = {
  small: { title: 'Small: 4 × 10 (48 × 25 mm)', cols: 4, rows: 10, w: 48, h: 25, qr: 21 },
  medium: { title: 'Medium: 3 × 7 (63.5 × 38 mm)', cols: 3, rows: 7, w: 63.5, h: 38.1, qr: 32 },
  large: { title: 'Large: 2 × 4 (99 × 67 mm)', cols: 2, rows: 4, w: 99.1, h: 67.7, qr: 55 },
} as const
const size = ref<keyof typeof SIZES>('medium')
const s = computed(() => SIZES[size.value])

const qr = ref<Record<string, string>>({})
watch(
  picked,
  async (list) => {
    const out: Record<string, string> = {}
    for (const a of list)
      out[a.id] = await QRCode.toDataURL(`${location.origin}/equipment/${a.id}?scan=1`, {
        margin: 0,
        width: 300,
        errorCorrectionLevel: 'M',
      })
    qr.value = out
  },
  { immediate: true },
)
const print = () => window.print()
const pages = computed(() => {
  const per = s.value.cols * s.value.rows
  return Array.from({ length: Math.ceil(picked.value.length / per) }, (_, i) =>
    picked.value.slice(i * per, (i + 1) * per),
  )
})
</script>

<template>
  <v-container fluid class="no-print">
    <div class="d-flex flex-wrap align-center ga-2 mb-4">
      <h1 class="text-h5 mr-auto">QR labels</h1>
      <v-select
        v-model="size"
        :items="Object.entries(SIZES).map(([value, v]) => ({ value, title: v.title }))"
        label="Label sheet"
        density="compact"
        hide-details
        style="max-width: 300px"
      />
      <v-btn color="primary" prepend-icon="mdi-printer" :disabled="!picked.length" @click="print()"
        >Print</v-btn
      >
    </div>
    <p class="text-medium-emphasis mb-4">
      {{ picked.length }} label{{ picked.length === 1 ? '' : 's' }} on {{ pages.length }} A4 sheet{{
        pages.length === 1 ? '' : 's'
      }}. Print at 100% (no “fit to page”). Scanning a label with any phone camera opens the machine
      in Inventra.
    </p>
  </v-container>
  <div class="sheets">
    <div
      v-for="(page, i) in pages"
      :key="i"
      class="sheet"
      :style="{
        gridTemplateColumns: `repeat(${s.cols}, ${s.w}mm)`,
        gridAutoRows: `${s.h}mm`,
      }"
    >
      <div v-for="a in page" :key="a.id" class="label">
        <img :src="qr[a.id]" :style="{ width: `${s.qr}mm`, height: `${s.qr}mm` }" alt="" />
        <div class="text">
          <div class="tag">{{ a.assetTag }}</div>
          <div class="name">{{ a.name }}</div>
          <div class="org">Power World</div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.sheets {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding-bottom: 24px;
}
.sheet {
  width: 210mm;
  min-height: 297mm;
  background: #fff;
  box-shadow: 0 0 4px rgba(0, 0, 0, 0.3);
  display: grid;
  justify-content: center;
  align-content: start;
  padding-top: 13mm;
}
.label {
  display: flex;
  align-items: center;
  gap: 2mm;
  padding: 2mm;
  overflow: hidden;
  outline: 1px dashed #ddd;
  color: #000;
}
.text {
  min-width: 0;
  line-height: 1.15;
}
.tag {
  font-weight: 700;
  font-size: 10pt;
}
.name {
  font-size: 8pt;
  overflow: hidden;
  text-overflow: ellipsis;
}
.org {
  font-size: 6.5pt;
  color: #555;
}
@media print {
  .sheets {
    gap: 0;
    padding: 0;
  }
  .sheet {
    box-shadow: none;
    break-after: page;
  }
  .label {
    outline: none;
  }
}
</style>

<style>
@media print {
  @page {
    size: A4;
    margin: 0;
  }
  .no-print,
  .v-navigation-drawer,
  .v-app-bar {
    display: none !important;
  }
  .v-main {
    padding: 0 !important;
  }
}
</style>
