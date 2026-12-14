import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'

export default defineConfig({
  plugins: [vue(), vuetify({ autoImport: true })],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@shared': fileURLToPath(new URL('./functions/src/shared', import.meta.url)),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['src/**/*.test.ts', 'functions/src/**/*.test.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'emulator',
          include: ['tests/**/*.test.ts'],
          testTimeout: 20000,
          fileParallelism: false,
        },
      },
    ],
  },
})
