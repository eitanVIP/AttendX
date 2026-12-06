import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { defineConfig } from 'vitest/config'
import serviceWorkerPlugin from './scripts/vite-sw-plugin.mjs'

// https://vite.dev/config/
export default defineConfig({
  // serviceWorkerPlugin: saves the app on the device so it opens with no signal (see scripts/sw.template.js).
  // The React Compiler (through Babel) memoises components and hooks by itself,
  // so a page only re-renders the parts whose data actually changed. `npm run
  // lint` warns about code it can't optimise (oxlint's react rules).
  plugins: [react(), babel({ presets: [reactCompilerPreset()] }), serviceWorkerPlugin()],
  build: {
    rolldownOptions: {
      output: {
        // Firebase and React go in their own files. They only change when a
        // package is upgraded, so after a normal deploy a phone downloads just
        // the app's own (small) files again and keeps these from its cache.
        codeSplitting: {
          groups: [
            { name: 'firebase', test: /node_modules[\\/](@firebase|firebase|re2js|idb|tslib)[\\/]/, priority: 2 },
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler|cookie|set-cookie-parser)[\\/]/, priority: 1 },
          ],
        },
      },
    },
    // Firebase on its own is bigger than Vite's default 500 kB warning, and
    // that's expected: it changes only on an upgrade, and the service worker
    // keeps it on the device.
    chunkSizeWarningLimit: 900,
  },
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
