import { describe, expect, it, vi } from 'vitest'
import { liveRead } from './live-read.mjs'

function fakeRef() {
  const ref = { listeners: [], stopped: 0 }
  ref.onSnapshot = (next, error) => {
    ref.listeners.push({ next, error })
    return () => ref.stopped++
  }
  return ref
}

describe('liveRead', () => {
  it('downloads once, then follows changes', async () => {
    const ref = fakeRef()
    const live = liveRead(ref)
    const first = live.read()
    ref.listeners[0].next('a')
    expect(await first).toBe('a')
    ref.listeners[0].next('b')
    expect(await live.read()).toBe('b')
    expect(ref.listeners).toHaveLength(1)
  })

  it('starts over after an error instead of using old data', async () => {
    const ref = fakeRef()
    const live = liveRead(ref)
    const first = live.read()
    ref.listeners[0].next('old')
    await first
    ref.listeners[0].error(new Error('lost'))
    const again = live.read()
    ref.listeners[1].next('new')
    expect(await again).toBe('new')
    expect(ref.stopped).toBe(1)
  })

  it('gives up when nothing answers, and the next read tries again', async () => {
    vi.useFakeTimers()
    const ref = fakeRef()
    const live = liveRead(ref, 1000)
    const first = expect(live.read()).rejects.toThrow('did not answer')
    await vi.advanceTimersByTimeAsync(1000)
    await first
    const again = live.read()
    ref.listeners[1].next('ok')
    expect(await again).toBe('ok')
    vi.useRealTimers()
  })
})
