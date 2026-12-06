import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reloadForNewVersion, reloadingLoader } from './lazyPage'

// A page file that a deploy replaced: the app reloads once into the new
// version, and never loops if the file still can't be loaded after that.
let storage
let reload

beforeEach(() => {
  storage = new Map()
  reload = vi.fn()
  vi.stubGlobal('sessionStorage', {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k),
  })
  vi.stubGlobal('window', { location: { reload } })
})

afterEach(() => vi.unstubAllGlobals())

const settled = (promise) => Promise.race([promise.then(() => 'resolved', () => 'rejected'), new Promise((r) => setTimeout(() => r('pending'), 20))])

describe('reloadingLoader', () => {
  it('passes a page through when its file loads', async () => {
    const page = { default: 'Page' }
    await expect(reloadingLoader(() => Promise.resolve(page))()).resolves.toBe(page)
    expect(reload).not.toHaveBeenCalled()
  })

  it('reloads once when the file is gone, and waits for the reload', async () => {
    const load = reloadingLoader(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')))
    expect(await settled(load())).toBe('pending')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('shows the error instead of reloading again after a reload', async () => {
    const load = reloadingLoader(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')))
    await settled(load())
    expect(await settled(load())).toBe('rejected')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('allows another reload after a page has loaded fine again', async () => {
    const failing = reloadingLoader(() => Promise.reject(new Error('gone')))
    await settled(failing())
    await reloadingLoader(() => Promise.resolve({}))()
    await settled(failing())
    expect(reload).toHaveBeenCalledTimes(2)
  })
})

describe('reloadForNewVersion', () => {
  it('never reloads when storage is unavailable', () => {
    vi.stubGlobal('sessionStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
    })
    expect(reloadForNewVersion()).toBe(false)
    expect(reload).not.toHaveBeenCalled()
  })
})
