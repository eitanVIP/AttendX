import { GeoPoint, Timestamp } from 'firebase/firestore'
import { describe, expect, it } from 'vitest'
import { EMULATOR_HOST, toRestFields, toRestValue } from '../../scripts/lib/firestore-rest.mjs'

describe('copying to the emulator', () => {
  it('only ever talks to this machine', () => {
    expect(EMULATOR_HOST).toMatch(/^127\.0\.0\.1:\d+$/)
  })

  it('keeps each kind of value as the same kind', () => {
    expect(toRestValue('hi')).toEqual({ stringValue: 'hi' })
    expect(toRestValue(true)).toEqual({ booleanValue: true })
    expect(toRestValue(7)).toEqual({ integerValue: '7' })
    expect(toRestValue(7.5)).toEqual({ doubleValue: 7.5 })
    expect(toRestValue(null)).toEqual({ nullValue: null })
    expect(toRestValue(new GeoPoint(1, 2))).toEqual({ geoPointValue: { latitude: 1, longitude: 2 } })
  })

  it('keeps a timestamp a timestamp', () => {
    const stamp = Timestamp.fromDate(new Date('2026-12-01T10:00:00.000Z'))
    expect(toRestValue(stamp)).toEqual({ timestampValue: '2026-12-01T10:00:00.000Z' })
  })

  it('copies lists and nested maps', () => {
    expect(toRestFields({ tasksDone: [{ id: 'a', title: 'Fix' }], n: 2 })).toEqual({
      tasksDone: { arrayValue: { values: [{ mapValue: { fields: { id: { stringValue: 'a' }, title: { stringValue: 'Fix' } } } }] } },
      n: { integerValue: '2' },
    })
  })

  it('refuses a value it cannot represent instead of dropping it', () => {
    expect(() => toRestValue(() => 1)).toThrow()
  })
})
