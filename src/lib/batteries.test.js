import { describe, expect, it } from 'vitest'
import {
  batteryName,
  buildReading,
  groupBySeason,
  healthOf,
  healthScore,
  labelTaken,
  milliohmToOhms,
  ohmsToMilliohm,
  readingProblem,
  summarizeBatteries,
} from './batteries'

describe('healthOf (the colour of a battery)', () => {
  it('puts 15 mΩ or less in competition, over 15 up to 20 in practice, over 20 in testing', () => {
    expect(healthOf(9)).toBe('competition')
    expect(healthOf(10)).toBe('competition')
    expect(healthOf(15)).toBe('competition')
    expect(healthOf(15.1)).toBe('practice')
    expect(healthOf(20)).toBe('practice')
    expect(healthOf(20.1)).toBe('testing')
  })
  it('is unknown with no resistance', () => {
    expect(healthOf('')).toBe('unknown')
    expect(healthOf(null)).toBe('unknown')
  })
})

describe('ohms and milliohms', () => {
  it('turns what the Beak shows (ohms) into whole milliohms', () => {
    expect(ohmsToMilliohm('0.010')).toBe(10)
    expect(ohmsToMilliohm(0.0124)).toBe(12)
    expect(ohmsToMilliohm('0.0155')).toBe(16)
    expect(ohmsToMilliohm('')).toBeNull()
  })
  it("turns saved milliohms back into the Beak's format when a reading is edited", () => {
    expect(milliohmToOhms(10)).toBe('0.010')
    expect(milliohmToOhms(12)).toBe('0.012')
    expect(milliohmToOhms(null)).toBe('')
  })
})

describe('buildReading', () => {
  const form = { batteryId: 'b1', date: '', v0: '12.8', v1: '', v2: '11.9', resistance: '0.012', charge: '' }
  it('turns the Beak numbers into numbers and fills the date', () => {
    expect(buildReading(form, '2026-03-01')).toEqual({
      batteryId: 'b1',
      date: '2026-03-01',
      v0: 12.8,
      v1: null,
      v2: 11.9,
      resistance: 12,
      charge: null,
    })
  })
  it('stores an empty box as null, not 0', () => {
    expect(buildReading({ ...form, resistance: '' }, '2026-03-01').resistance).toBeNull()
  })
})

describe('readingProblem', () => {
  const ok = { batteryId: 'b1', v0: '12.8', v1: '', v2: '', resistance: '', charge: '' }
  it('accepts a reading with one number', () => {
    expect(readingProblem(ok)).toBeNull()
  })
  it('refuses the obvious mistakes', () => {
    expect(readingProblem({ ...ok, batteryId: '' })).toMatch(/battery/)
    expect(readingProblem({ ...ok, v0: '' })).toMatch(/at least one/)
    expect(readingProblem({ ...ok, v0: '128' })).toMatch(/20 V/)
    expect(readingProblem({ ...ok, v2: '-1' })).toMatch(/20 V/)
    expect(readingProblem({ ...ok, v0: '12.4', v2: '12.5' })).toMatch(/V2 cannot be higher than V0/)
    expect(readingProblem({ ...ok, v0: '12.4', v1: '12.5' })).toMatch(/V1 cannot be higher than V0/)
    expect(readingProblem({ ...ok, resistance: '-0.01' })).toMatch(/negative/)
    expect(readingProblem({ ...ok, resistance: '12' })).toMatch(/ohms/)
    expect(readingProblem({ ...ok, charge: '140' })).toMatch(/130/)
  })
  it('accepts V2 and V1 equal to or below V0, and either one without V0', () => {
    expect(readingProblem({ ...ok, v0: '12.4', v1: '12.4', v2: '11.9' })).toBeNull()
    expect(readingProblem({ ...ok, v0: '', v2: '12.9' })).toBeNull()
  })
  it("accepts the Beak's own limit for charge", () => {
    expect(readingProblem({ ...ok, charge: '130' })).toBeNull()
  })
})

describe('summarizeBatteries', () => {
  const batteries = [
    { id: 'a', label: 'B1' },
    { id: 'b', label: 'B2', retired: true },
    { id: 'c', label: 'B3' },
  ]
  const readings = [
    { id: '1', batteryId: 'a', date: '2026-03-01', resistance: 12, v0: 12.8, v2: 12.1 },
    { id: '2', batteryId: 'a', date: '2026-03-05', resistance: 18, v0: 12.7, v2: 11.8 },
    { id: '3', batteryId: 'a', date: '2026-03-06', resistance: null, v0: 12.6 },
    { id: '4', batteryId: 'b', date: '2026-02-01', resistance: 25 },
  ]
  const [a, b, c] = summarizeBatteries(batteries, readings)

  it('picks the latest reading and the latest one with a resistance', () => {
    expect(a.latest.id).toBe('3')
    expect(a.latestResistance.id).toBe('2')
    expect(a.uses).toBe(3)
  })
  it('takes its colour from the latest resistance', () => {
    expect(a.health).toBe('practice')
  })
  it('treats a retired battery as retired whatever it read', () => {
    expect(b.health).toBe('retired')
  })
  it('has no data for a battery with no readings', () => {
    expect(c.latest).toBeNull()
    expect(c.health).toBe('unknown')
  })
})

describe('seasons', () => {
  const batteries = [
    { id: 'a', label: 'B10', season: '2026' },
    { id: 'b', label: 'B2', season: '2026' },
    { id: 'c', label: 'B1', season: '2025' },
    { id: 'd', label: 'B1', season: '2026' },
    { id: 'e', label: 'Old' },
  ]
  const summaries = summarizeBatteries(batteries, [])

  it('groups batteries by season, newest first, no season last, labels in number order', () => {
    const groups = groupBySeason(summaries)
    expect(groups.map((g) => g.season)).toEqual(['2026', '2025', ''])
    expect(groups[0].items.map((s) => s.battery.label)).toEqual(['B1', 'B2', 'B10'])
  })
  it('lets the same label exist in different seasons but not twice in one', () => {
    expect(labelTaken(batteries, 'B1', '2027')).toBe(false)
    expect(labelTaken(batteries, 'b1', '2026')).toBe(true)
    expect(labelTaken(batteries, 'B1', '2026', 'd')).toBe(false)
    expect(labelTaken(batteries, 'Old', '')).toBe(true)
  })
  it('names a battery with its season only where seasons are mixed', () => {
    expect(batteryName({ label: 'B1', season: '2026' }, true)).toBe('B1 · 2026')
    expect(batteryName({ label: 'B1', season: '2026' }, false)).toBe('B1')
    expect(batteryName({ label: 'B1' }, true)).toBe('B1')
  })
})

describe('the card', () => {
  it('fills the ring from empty (25 mΩ) to full (8 mΩ)', () => {
    expect(healthScore(8)).toBe(1)
    expect(healthScore(5)).toBe(1)
    expect(healthScore(25)).toBe(0)
    expect(healthScore(40)).toBe(0)
    expect(healthScore(16.5)).toBeCloseTo(0.5)
    expect(healthScore('')).toBeNull()
  })
  it('keeps the last resistances, oldest first, and which way the resistance moved', () => {
    const [a, b] = summarizeBatteries(
      [{ id: 'a', label: 'B1' }, { id: 'b', label: 'B2' }],
      [
        { id: '1', batteryId: 'a', date: '2026-03-01', resistance: 12 },
        { id: '2', batteryId: 'a', date: '2026-03-05', resistance: 10 },
        { id: '3', batteryId: 'a', date: '2026-03-06', resistance: 11 },
      ]
    )
    expect(a.recent).toEqual([12, 10, 11])
    expect(a.trend).toBe(1)
    expect(b.recent).toEqual([])
    expect(b.trend).toBe(0)
  })
})
