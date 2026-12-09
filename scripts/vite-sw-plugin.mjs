// Vite plugin: after a production build, writes dist/sw.js - the service worker
// template (scripts/sw.template.js) with the list of every file of the build,
// so the whole app is saved on the device and opens with no signal.
//
// To ship a build WITHOUT the worker (a kill switch): build with
// VITE_NO_SERVICE_WORKER=true. That writes a worker that clears its own
// caches and unregisters itself, so devices that already have one let go of it.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, relative } from 'node:path'

// Not saved ahead of time: the screenshots of the guide are big and only
// needed when that page is opened (they are saved the first time they are seen).
// version.json says which version is live, so it must never come from a saved copy.
const SKIP = [/^sw\.js$/, /^version\.json$/, /^guide\//]

function listFiles(dir, root = dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    return statSync(full).isDirectory() ? listFiles(full, root) : [relative(root, full).split('\\').join('/')]
  })
}

export function buildServiceWorker(template, files, version) {
  const urls = ['/', ...files.filter((f) => !SKIP.some((re) => re.test(f))).map((f) => `/${f}`)]
  return template.replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify([...new Set(urls)]))
}

const KILL_SWITCH = `// Service worker switched off for this build: forget everything and step aside.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) await caches.delete(name)
      await self.registration.unregister()
      for (const client of await self.clients.matchAll()) client.navigate(client.url)
    })()
  )
})
`

export default function serviceWorkerPlugin() {
  let outDir = 'dist'
  let root = process.cwd()
  return {
    name: 'attendx-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = join(config.root, config.build.outDir)
      root = config.root
    },
    closeBundle() {
      if (process.env.VITE_NO_SERVICE_WORKER === 'true') {
        writeFileSync(join(outDir, 'sw.js'), KILL_SWITCH)
        return
      }
      const files = listFiles(outDir)
      const hash = createHash('sha1')
      for (const file of files.filter((f) => f !== 'sw.js').sort()) hash.update(file).update(readFileSync(join(outDir, file)))
      const template = readFileSync(join(root, 'scripts', 'sw.template.js'), 'utf8')
      writeFileSync(join(outDir, 'sw.js'), buildServiceWorker(template, files, `${Date.now().toString(36)}-${hash.digest('hex').slice(0, 8)}`))
    },
  }
}
