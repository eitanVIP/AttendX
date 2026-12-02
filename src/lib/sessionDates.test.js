import { describe, expect, it } from 'vitest'
import { sessionsOnDate } from './sessionDates'

const sessions = [
  { id: 'a', date: '2026-12-01', name: 'Weekly' },
  { id: 'b', date: '2026-12-02', name: 'Mechanics' },
  { id: 'c', date: '2026-12-02', name: 'Control' },
]

describe('sessionsOnDate', () => {
  it('finds every meeting on that day', () => {
    expect(sessionsOnDate(sessions, '2026-12-02').map((s) => s.id)).toEqual(['b', 'c'])
  })

  it('finds nothing on a free day', () => {
    expect(sessionsOnDate(sessions, '2026-12-03')).toEqual([])
  })

  it('leaves out the meeting being edited', () => {
    expect(sessionsOnDate(sessions, '2026-12-02', 'b').map((s) => s.id)).toEqual(['c'])
  })

  it('copes with no date or no meetings', () => {
    expect(sessionsOnDate(sessions, '')).toEqual([])
    expect(sessionsOnDate(undefined, '2026-12-02')).toEqual([])
  })
})
