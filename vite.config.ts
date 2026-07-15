import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  base: '/boq-diff/',
  plugins: [react()],
  worker: {
    format: 'es',
  },
  build: {
    // Excel parsing and report generation are isolated in on-demand chunks below this budget.
    chunkSizeWarningLimit: 1_000,
    sourcemap: true,
    target: 'es2022',
  },
})
