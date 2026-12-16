import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

// Separate from vite.config.ts on purpose: vite-plugin-vuetify breaks Vitest 5 test collection
// ("Cannot read properties of undefined (reading 'config')"), and unit tests don't render components.
export default defineConfig({
  cacheDir: 'node_modules/.vite-test', // don't share the dev server's dep cache
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // fsModuleCache served stale transformed modules after file changes (describe() → "reading 'config'").
  test: { include: ['src/**/*.test.ts'], fsModuleCache: false },
})
