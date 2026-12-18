import { rmSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

// Separate from vite.config.ts on purpose: vite-plugin-vuetify breaks Vitest 5 test collection
// ("Cannot read properties of undefined (reading 'config')"), and unit tests don't render components.
// Windows: a stale cache dir intermittently made describe() fail with "reading 'config'"; start clean.
rmSync('node_modules/.vite-test', { recursive: true, force: true })

export default defineConfig({
  cacheDir: 'node_modules/.vite-test', // don't share the dev server's dep cache
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // fsModuleCache served stale transformed modules after file changes (describe() → "reading 'config'").
  test: {
    include: ['src/**/*.test.ts'],
    fsModuleCache: false,
    // Placeholder config so modules that set up Firebase can be imported; unit tests never reach the network.
    env: { VITE_FIREBASE_PROJECT_ID: 'unit-test', VITE_FIREBASE_API_KEY: 'unit-test' },
  },
})
