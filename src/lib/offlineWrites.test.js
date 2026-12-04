import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearFailedWrites, getWriteState, settleSoon } from './offlineWrites'

// A write the test settles by hand, like the promise Firestore gives back.
function manualWrite() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('settleSoon', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    clearFailedWrites()
  })
  afterEach(() => vi.useRealTimers())

  it('finishes as soon as the server accepts the write', async () => {
    const w = manualWrite()
    const done = settleSoon(w.promise, { isOffline: () => false })
    expect(getWriteState().pending).toBe(1)
    w.resolve('ok')
    await expect(done).resolves.toBe('ok')
    expect(getWriteState().pending).toBe(0)
  })

  it('passes on a refusal that comes quickly', async () => {
    const w = manualWrite()
    const done = settleSoon(w.promise, { isOffline: () => false })
    w.reject(new Error('permission-denied'))
    await expect(done).rejects.toThrow('permission-denied')
    expect(getWriteState()).toMatchObject({ pending: 0, failed: 0 })
  })

  it('counts the change as saved on the device when the server does not answer, and keeps it as waiting', async () => {
    const w = manualWrite()
    const done = settleSoon(w.promise, { isOffline: () => false, waitMs: 2500 })
    vi.advanceTimersByTime(2499)
    expect(getWriteState().pending).toBe(1)
    vi.advanceTimersByTime(1)
    await expect(done).resolves.toBeUndefined()
    // still waiting to upload
    expect(getWriteState().pending).toBe(1)
    w.resolve()
    await Promise.resolve()
    expect(getWriteState().pending).toBe(0)
  })

  it('does not wait long when the browser knows it is offline', async () => {
    const w = manualWrite()
    const done = settleSoon(w.promise, { isOffline: () => true, offlineMs: 60, waitMs: 2500 })
    vi.advanceTimersByTime(60)
    await expect(done).resolves.toBeUndefined()
    expect(getWriteState().pending).toBe(1)
    w.resolve()
    await Promise.resolve()
    expect(getWriteState().pending).toBe(0)
  })

  it('remembers a refusal that arrives after the screen moved on', async () => {
    const w = manualWrite()
    const done = settleSoon(w.promise, { isOffline: () => true, offlineMs: 10 })
    vi.advanceTimersByTime(10)
    await done
    w.reject(new Error('permission-denied'))
    await Promise.resolve()
    await Promise.resolve()
    expect(getWriteState()).toMatchObject({ pending: 0, failed: 1 })
    clearFailedWrites()
    expect(getWriteState().failed).toBe(0)
  })
})
