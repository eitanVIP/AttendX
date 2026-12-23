import { describe, expect, it } from 'vitest'
import { syncAge } from './syncAge'

const now = Date.parse('2027-01-10T12:00:00Z')

describe('syncAge', () => {
  it('counts in minutes, then hours, then days, and is stale after an hour', () => {
    expect(syncAge('2027-01-10T11:57:00Z', now)).toEqual({ value: 3, unit: 'minute', stale: false })
    expect(syncAge('2027-01-10T09:30:00Z', now)).toEqual({ value: 2, unit: 'hour', stale: true })
    expect(syncAge('2027-01-07T12:00:00Z', now)).toEqual({ value: 3, unit: 'day', stale: true })
  })
  it('is unknown without a time', () => {
    expect(syncAge('', now)).toBe(null)
  })
})
