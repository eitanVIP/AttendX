import { describe, expect, it } from 'vitest'
import { restoredData, TRASH_COLLECTIONS } from './trashRules'

describe('restoredData', () => {
  it('drops the calendar link of a restored task', () => {
    const data = { title: 'Wire the robot', googleCalendarEventId: 'abc', calendarSynced: 'x', statusId: 's1' }
    expect(restoredData('task', data)).toEqual({ title: 'Wire the robot', statusId: 's1' })
  })

  it('keeps a student or meeting exactly as it was', () => {
    const student = { fullName: 'Dana', divisions: ['x'], order: 5 }
    expect(restoredData('student', student)).toEqual(student)
    const session = { date: '2026-12-01', attendance: { s1: 'present' } }
    expect(restoredData('session', session)).toEqual(session)
  })

  it('copes with nothing', () => {
    expect(restoredData('task', undefined)).toEqual({})
  })
})

describe('TRASH_COLLECTIONS', () => {
  it('maps each kind to its collection', () => {
    expect(TRASH_COLLECTIONS).toEqual({ student: 'students', session: 'sessions', task: 'tasks', match: 'matches' })
  })
})
