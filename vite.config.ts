import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

const src = (p: string) => fileURLToPath(new URL('./src/' + p, import.meta.url))

export default defineConfig({
  base: '/lab-storage-map/',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': src(''),
      // Ketcher expects Node's EventEmitter; use the browser port.
      events: 'events/',
      // The macromolecule editor is turned off; this stand-in avoids its reopen crash (see the file).
      'ketcher-macromolecules': src('lib/chem/ketcherMacromoleculesStub.tsx'),
    },
    dedupe: ['react', 'react-dom'],
  },
  // Pre-bundle Ketcher (shares the app's React) and RDKit (CommonJS → ESM).
  optimizeDeps: { include: ['ketcher-react', 'ketcher-standalone', 'ketcher-core', '@rdkit/rdkit'] },
  worker: { format: 'es' },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'apps-script/**/*.test.ts'] },
})
