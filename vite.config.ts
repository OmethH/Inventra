import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'

export default defineConfig({
  // vite-plugin-vuetify breaks vitest 5 runs (describe() sees no runner); tests don't render components.
  plugins: [vue(), !process.env.VITEST && vuetify({ autoImport: true })],
  // Separate cache so tests don't collide with a running dev server re-optimising deps.
  cacheDir: process.env.VITEST ? 'node_modules/.vite-test' : undefined,
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { include: ['src/**/*.test.ts'] },
})
