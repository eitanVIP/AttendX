import { describe, expect, it } from 'vitest'
import { isFirstLoadAfterUpdate, liveVersionDiffers, versionLabel } from './appVersion'

describe('liveVersionDiffers', () => {
  const live = (builtAt, ok = true) => async () => ({ ok, json: async () => ({ builtAt }) })

  it('offers an update only when the live version is a different one', async () => {
    expect(await liveVersionDiffers(live('2026-12-06T21:30:00.000Z'), '2026-12-06T21:23:00.000Z')).toBe(true)
    expect(await liveVersionDiffers(live('2026-12-06T21:23:00.000Z'), '2026-12-06T21:23:00.000Z')).toBe(false)
  })

  it('stays quiet when it cannot tell', async () => {
    expect(await liveVersionDiffers(live('x', false), 'y')).toBe(false)
    expect(
      await liveVersionDiffers(async () => {
        throw new Error('offline')
      }, 'y')
    ).toBe(false)
    expect(await liveVersionDiffers(live(undefined), 'y')).toBe(false)
    expect(await liveVersionDiffers(live('x'), '')).toBe(false)
  })
})

const memory = () => {
  const map = new Map()
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, v) }
}

describe('isFirstLoadAfterUpdate', () => {
  it('says nothing on a device that has never opened the app', () => {
    expect(isFirstLoadAfterUpdate(memory(), '2026-12-06T14:00:00.000Z')).toBe(false)
  })

  it('says so once, on the first load of a new version', () => {
    const storage = memory()
    isFirstLoadAfterUpdate(storage, '2026-12-06T14:00:00.000Z')
    expect(isFirstLoadAfterUpdate(storage, '2026-12-06T15:00:00.000Z')).toBe(true)
    expect(isFirstLoadAfterUpdate(storage, '2026-12-06T15:00:00.000Z')).toBe(false)
  })

  it('copes with no version stamp or no storage', () => {
    expect(isFirstLoadAfterUpdate(memory(), '')).toBe(false)
    expect(isFirstLoadAfterUpdate(null, '2026-12-06T14:00:00.000Z')).toBe(false)
    const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => {} }
    expect(isFirstLoadAfterUpdate(broken, '2026-12-06T14:00:00.000Z')).toBe(false)
  })
})

describe('versionLabel', () => {
  it('shows the build time as a date and time', () => {
    expect(versionLabel('2026-12-06T14:55:00.000Z')).toMatch(/2026/)
    expect(versionLabel('2026-12-06T14:55:00.000Z')).toMatch(/16:55/) // Asia/Jerusalem, as the tests run
  })

  it('is empty without a stamp', () => {
    expect(versionLabel('')).toBe('')
    expect(versionLabel('not a date')).toBe('')
  })
})
