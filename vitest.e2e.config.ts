import { rmSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

// End-to-end tests: the app's real service code against the DEV Firebase project (.env.local),
// signed in as seeded demo users. Needs .secrets/service-account.json for setup and cleanup.
// Windows: a stale cache dir intermittently made describe() fail with "reading 'config'"; start clean.
rmSync('node_modules/.vite-test', { recursive: true, force: true })

export default defineConfig({
  cacheDir: 'node_modules/.vite-test',

  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    include: ['e2e/**/*.e2e.ts'],
    fsModuleCache: false,
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
})
