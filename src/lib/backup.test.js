import { describe, expect, it } from 'vitest'
import { toPlain } from './plainData'

describe('toPlain', () => {
  it('turns Firestore timestamps into text and leaves plain values alone', () => {
    const stamp = { toDate: () => new Date('2026-12-01T10:00:00Z') }
    expect(toPlain({ at: stamp, n: 3, s: 'x', ok: false, nothing: null })).toEqual({ at: '2026-12-01T10:00:00.000Z', n: 3, s: 'x', ok: false, nothing: null })
  })

  it('goes into lists and nested objects', () => {
    const stamp = { toDate: () => new Date('2026-01-02T00:00:00Z') }
    expect(toPlain({ list: [{ when: stamp }, 1], deep: { inner: { when: stamp } } })).toEqual({
      list: [{ when: '2026-01-02T00:00:00.000Z' }, 1],
      deep: { inner: { when: '2026-01-02T00:00:00.000Z' } },
    })
  })
})
