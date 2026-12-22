<script setup lang="ts">
import { computed } from 'vue'

/** Grouped bars of two daily/weekly counts on one axis. Hover or focus a group for its numbers. */
const props = defineProps<{
  groups: { label: string; title: string; a: number; b: number }[]
  names: [string, string]
}>()

// Round the axis top up to an even step so the middle gridline is a whole number.
const top = computed(() => {
  const n = Math.max(0, ...props.groups.flatMap((g) => [g.a, g.b]))
  return (
    [2, 4, 6, 10, 20, 40, 60, 100, 200, 400, 600, 1000].find((s) => s >= n) ??
    Math.ceil(n / 1000) * 1000
  )
})
const empty = computed(() => props.groups.every((g) => !g.a && !g.b))
const pct = (n: number) => `${(n / top.value) * 100}%`
const summary = computed(
  () =>
    `${props.names[0]} and ${props.names[1]}: ` +
    props.groups.map((g) => `${g.title} ${g.a} and ${g.b}`).join('; '),
)
</script>

<template>
  <div>
    <div class="d-flex flex-wrap ga-4 mb-3 text-body-2 text-medium-emphasis">
      <span class="d-flex align-center ga-2"><i class="key s1" />{{ names[0] }}</span>
      <span class="d-flex align-center ga-2"><i class="key s2" />{{ names[1] }}</span>
    </div>
    <div class="plot" role="img" :aria-label="summary">
      <div class="grid">
        <div v-for="t in [top, top / 2, 0]" :key="t" class="line">
          <span>{{ t }}</span>
        </div>
      </div>
      <div v-if="empty" class="empty text-body-2 text-medium-emphasis">
        No transfers or repair jobs in this period.
      </div>
      <div class="groups">
        <div v-for="g in groups" :key="g.title" class="group" tabindex="0">
          <div class="bars">
            <span class="bar s1" :style="{ height: pct(g.a) }" />
            <span class="bar s2" :style="{ height: pct(g.b) }" />
          </div>
          <div class="tip">
            <div class="font-weight-bold mb-1">{{ g.title }}</div>
            <div class="d-flex align-center ga-2">
              <i class="key s1" />{{ names[0] }}: {{ g.a }}
            </div>
            <div class="d-flex align-center ga-2">
              <i class="key s2" />{{ names[1] }}: {{ g.b }}
            </div>
          </div>
          <div class="x">{{ g.label }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.key {
  width: 10px;
  height: 10px;
  border-radius: 3px;
  display: inline-block;
}
.s1 {
  background: rgb(var(--v-theme-series1));
}
.s2 {
  background: rgb(var(--v-theme-series2));
}
.plot {
  position: relative;
  height: 220px;
  padding-left: 28px;
  padding-bottom: 24px;
}
.grid {
  position: absolute;
  inset: 0 0 24px 28px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  pointer-events: none;
}
.line {
  border-top: 1px solid rgba(var(--v-border-color), 0.08);
  position: relative;
  height: 0;
}
.line span {
  position: absolute;
  left: -28px;
  top: -8px;
  font-size: 11px;
  opacity: 0.55;
  width: 22px;
  text-align: right;
}
.empty {
  position: absolute;
  inset: 0 0 24px 28px;
  display: grid;
  place-items: center;
  z-index: 1;
  pointer-events: none;
}
.groups {
  position: relative;
  height: 100%;
  display: flex;
  gap: 4px;
}
.group {
  flex: 1;
  position: relative;
  display: flex;
  flex-direction: column;
  outline: none;
  border-radius: 6px;
}
.group:hover,
.group:focus-visible {
  background: rgba(var(--v-border-color), 0.05);
}
.bars {
  flex: 1;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 2px;
}
.bar {
  width: min(16px, 38%);
  border-radius: 4px 4px 0 0;
  transition: height 0.3s ease;
}
.x {
  position: absolute;
  bottom: -22px;
  left: 0;
  right: 0;
  text-align: center;
  font-size: 11px;
  opacity: 0.7;
  white-space: nowrap;
  overflow: hidden;
}
.tip {
  display: none;
  position: absolute;
  bottom: calc(100% - 40px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 2;
  min-width: 140px;
  padding: 8px 10px;
  border-radius: 8px;
  font-size: 12px;
  background: rgb(var(--v-theme-surface-variant));
  color: rgb(var(--v-theme-on-surface-variant));
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
  pointer-events: none;
}
.group:hover .tip,
.group:focus-visible .tip {
  display: block;
}
.group:first-child .tip {
  left: 0;
  transform: none;
}
.group:last-child .tip {
  left: auto;
  right: 0;
  transform: none;
}
</style>
