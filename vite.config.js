import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import serviceWorkerPlugin from './scripts/vite-sw-plugin.mjs'

// https://vite.dev/config/
export default defineConfig({
  // serviceWorkerPlugin: saves the app on the device so it opens with no signal (see scripts/sw.template.js).
  plugins: [react(), serviceWorkerPlugin()],
  // `npm test` - the unit tests next to the code they cover (src/**/*.test.js).
  // They are the gate every change has to pass before it can reach dev or
  // main (see .github/workflows/ci.yml and deploy.yml).
  test: {
    environment: 'node',
    include: ['src/**/*.test.js'],
    // A fixed zone so date maths behaves the same on every machine and on CI.
    env: { TZ: 'Asia/Jerusalem' },
  },
})
