import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { execSync } from 'node:child_process'
import serviceWorkerPlugin from './scripts/vite-sw-plugin.mjs'

// Which version this is, shown at the bottom of the side menu and in the
// "AttendX was updated" note (see src/lib/appVersion.js): when it was built,
// and from which commit (GitHub Actions sets GITHUB_SHA; locally it asks git).
function currentCommit() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7)
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return ''
  }
}

// One stamp per build: compiled into the app and written to /version.json,
// which an open app reads to tell whether a newer version is live.
const BUILT_AT = new Date().toISOString()

function versionFile() {
  return {
    name: 'attendx-version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ builtAt: BUILT_AT }) })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  // serviceWorkerPlugin: saves the app on the device so it opens with no signal (see scripts/sw.template.js).
  // No React Compiler: it was on for one deploy (6 Dec 2026) and crashed the
  // Certifications page - it turned `editForm?.scopeDivision` into a memo
  // dependency read as `editForm.scopeDivision`, which throws while editForm is
  // null. `a?.b` is everywhere in this code, so it stays off.
  plugins: [react(), versionFile(), serviceWorkerPlugin()],
  define: {
    __APP_BUILT_AT__: JSON.stringify(BUILT_AT),
    __APP_COMMIT__: JSON.stringify(currentCommit()),
  },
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
    include: ['src/**/*.test.js', 'scripts/**/*.test.js'],
    // A fixed zone so date maths behaves the same on every machine and on CI.
    env: { TZ: 'Asia/Jerusalem' },
  },
})
