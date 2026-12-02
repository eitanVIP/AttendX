import { describe, expect, it } from 'vitest'
import { describeError, isIgnoredError } from './errorReport'

describe('isIgnoredError', () => {
  it('ignores browser noise and stale-tab page loads', () => {
    expect(isIgnoredError('ResizeObserver loop completed with undelivered notifications.')).toBe(true)
    expect(isIgnoredError('Script error.')).toBe(true)
    expect(isIgnoredError('Failed to fetch dynamically imported module: https://x/assets/Tasks-1.js')).toBe(true)
  })

  it('keeps real errors', () => {
    expect(isIgnoredError("Cannot read properties of undefined (reading 'name')")).toBe(false)
  })
})

describe('describeError', () => {
  it('keeps the message and stack, cut to the size the rules allow', () => {
    const big = new Error('x'.repeat(500))
    big.stack = 's'.repeat(3000)
    const described = describeError(big)
    expect(described.message).toHaveLength(300)
    expect(described.stack).toHaveLength(1500)
  })

  it('copes with something that is not an Error', () => {
    expect(describeError('plain text')).toEqual({ message: 'plain text', stack: '' })
    expect(describeError(undefined).message).toBe('Unknown error')
  })
})
