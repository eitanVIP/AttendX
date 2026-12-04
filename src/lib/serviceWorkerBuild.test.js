import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildServiceWorker } from '../../scripts/vite-sw-plugin.mjs'

const template = readFileSync(new URL('../../scripts/sw.template.js', import.meta.url), 'utf8')

describe('service worker build', () => {
  const files = ['index.html', 'assets/index-abc.js', 'assets/Competition-def.js', 'icon-192.png', 'manifest.webmanifest', 'guide/shot.png', 'sw.js']
  const built = buildServiceWorker(template, files, 'v1')

  it('saves the page and every file of the app, but not the worker itself or the guide pictures', () => {
    const list = JSON.parse(built.match(/const PRECACHE = (\[.*\])/)[1])
    expect(list).toEqual(['/', '/index.html', '/assets/index-abc.js', '/assets/Competition-def.js', '/icon-192.png', '/manifest.webmanifest'])
  })

  it('leaves no placeholder behind', () => {
    expect(built).toContain("const VERSION = 'v1'")
    expect(built).not.toContain('__VERSION__')
    expect(built).not.toContain('__PRECACHE__')
  })

  it('never touches other sites (Firebase, Google, The Blue Alliance) or the sign-in helper pages', () => {
    expect(built).toContain('url.origin !== self.location.origin')
    expect(built).toContain("'/__/'")
  })
})
