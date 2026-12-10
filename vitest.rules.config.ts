// Tests of firestore.rules against the Firestore emulator. Run with: npm run test:rules
import { defineConfig } from 'vitest/config'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { environment: 'node', include: ['rules-tests/**/*.test.ts'], testTimeout: 20000, fileParallelism: false },
})
