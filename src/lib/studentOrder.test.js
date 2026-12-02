import { describe, expect, it } from 'vitest'
import { nextSort, sortStudents } from './studentOrder'

const names = (list) => list.map((s) => s.fullName)

describe('sortStudents by grade', () => {
  const list = [
    { fullName: 'D', grade: 'יב' },
    { fullName: 'A', grade: 'ט' },
    { fullName: 'C', grade: 'יא' },
    { fullName: 'B', grade: 'י' },
  ]

  it('goes from 9th to 12th going down', () => {
    expect(names(sortStudents(list, 'grade', 'asc'))).toEqual(['A', 'B', 'C', 'D'])
  })

  it('goes from 12th to 9th the other way', () => {
    expect(names(sortStudents(list, 'grade', 'desc'))).toEqual(['D', 'C', 'B', 'A'])
  })

  it('keeps a student with no grade at the bottom either way', () => {
    const withNone = [{ fullName: 'None' }, ...list]
    expect(names(sortStudents(withNone, 'grade', 'asc')).at(-1)).toBe('None')
    expect(names(sortStudents(withNone, 'grade', 'desc')).at(-1)).toBe('None')
  })

  it('accepts grades written with quotes', () => {
    expect(names(sortStudents([{ fullName: 'x', grade: 'י"ב' }, { fullName: 'y', grade: 'ט' }], 'grade', 'desc'))).toEqual(['x', 'y'])
  })

  it('sorts by name inside a grade', () => {
    const same = [{ fullName: 'Dana', grade: 'י' }, { fullName: 'Avi', grade: 'י' }]
    expect(names(sortStudents(same, 'grade', 'desc'))).toEqual(['Avi', 'Dana'])
  })
})

describe('sortStudents by status', () => {
  const list = [
    { fullName: 'Auto', active: false, status: 'active' },
    { fullName: 'Manual', active: false, status: 'inactive' },
    { fullName: 'On', active: true, status: 'active' },
  ]

  it('puts active first going down, auto-inactive first the other way', () => {
    expect(names(sortStudents(list, 'status', 'asc'))).toEqual(['On', 'Manual', 'Auto'])
    expect(names(sortStudents(list, 'status', 'desc'))).toEqual(['Auto', 'Manual', 'On'])
  })
})

describe('sortStudents by plan', () => {
  const list = [
    { fullName: 'B1', planInfo: { plan: 'Plan B' } },
    { fullName: 'None' },
    { fullName: 'A1', planInfo: { plan: 'Plan A' } },
  ]

  it('orders the plans and keeps students with no plan last', () => {
    expect(names(sortStudents(list, 'plan', 'asc'))).toEqual(['A1', 'B1', 'None'])
    expect(names(sortStudents(list, 'plan', 'desc'))).toEqual(['B1', 'A1', 'None'])
  })
})

describe('sortStudents by name and with no column', () => {
  it('sorts names and leaves the list alone with no (or an unknown) column', () => {
    const list = [{ fullName: 'B' }, { fullName: 'A' }]
    expect(names(sortStudents(list, 'name', 'asc'))).toEqual(['A', 'B'])
    expect(sortStudents(list, null)).toBe(list)
    expect(sortStudents(list, 'nope')).toBe(list)
  })

  it('does not change the list it is given', () => {
    const list = [{ fullName: 'B' }, { fullName: 'A' }]
    sortStudents(list, 'name', 'asc')
    expect(names(list)).toEqual(['B', 'A'])
  })
})

describe('nextSort', () => {
  it('goes ascending, then descending, then back to the stored order', () => {
    const first = nextSort({ key: null, dir: 'asc' }, 'grade')
    expect(first).toEqual({ key: 'grade', dir: 'asc' })
    const second = nextSort(first, 'grade')
    expect(second).toEqual({ key: 'grade', dir: 'desc' })
    expect(nextSort(second, 'grade')).toEqual({ key: null, dir: 'asc' })
  })

  it('starts a different column ascending', () => {
    expect(nextSort({ key: 'grade', dir: 'desc' }, 'status')).toEqual({ key: 'status', dir: 'asc' })
  })
})
