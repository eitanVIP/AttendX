import { describe, expect, it } from 'vitest'
import { isMentorTask, isTaken, mergeMentors, ownerFields, ownerName, ownerValue } from './mentors'
import { isOpenFor } from './studentTasks'
import { EMPTY_TASK, assigneeOptions, describeChange, duplicateOf, filterTasksByAssignee, needsYou, nextOccurrence, taskStats, taskStreaksByStudent, workloadRows } from './tasks'

const statuses = [{ id: 'todo', name: 'To do' }, { id: 'done', name: 'Done', done: true }]
const students = [{ id: 's1', fullName: 'Dana' }]
const mentors = [{ id: 'm1', name: 'Avi' }, { id: 'm2', name: 'Gone', removed: true }]
const now = Date.parse('2026-12-28T12:00:00Z')
const task = (id, extra) => ({ id, ...EMPTY_TASK, title: id, statusId: 'todo', division: 'Software', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-20T00:00:00Z', ...extra })

describe('who has a task', () => {
  it('goes to the picker and back', () => {
    for (const fields of [{ assigneeId: 's1', mentorId: '' }, { assigneeId: '', mentorId: 'm1' }, { assigneeId: '', mentorId: '' }]) {
      expect(ownerFields(ownerValue(fields))).toEqual(fields)
    }
  })
  it('names students, mentors and removed mentors', () => {
    expect(ownerName({ assigneeId: 's1' }, students, mentors)).toBe('Dana')
    expect(ownerName({ mentorId: 'm1' }, students, mentors)).toBe('Avi')
    expect(ownerName({ mentorId: 'm2' }, students, mentors)).toBe('Gone')
    expect(ownerName({}, students, mentors)).toBe('')
  })
  it('gives the task to the student when both are set', () => {
    const both = { assigneeId: 's1', mentorId: 'm1' }
    expect(isMentorTask(both)).toBe(false)
    expect(ownerName(both, students, mentors)).toBe('Dana')
  })
  it('writes a change of owner into the history', () => {
    const ctx = { statuses, students, mentors }
    expect(describeChange(task('a', { assigneeId: 's1' }), ownerFields('m:m1'), ctx)).toBe('Assignee: Dana → Avi')
    expect(describeChange(task('a', { mentorId: 'm1' }), ownerFields(''), ctx)).toBe('Assignee: Avi → nobody')
    expect(describeChange(task('a', { mentorId: 'm1' }), { title: 'a' }, ctx)).toBe('')
  })
  it('stays on copies and on the next one of a repeating task', () => {
    const own = task('a', { mentorId: 'm1', repeat: 'weekly', dueDate: '2026-12-20' })
    expect(duplicateOf(own, 'todo').mentorId).toBe('m1')
    expect(nextOccurrence(own, '2026-12-28').mentorId).toBe('m1')
  })
})

describe("a mentor's task", () => {
  const mine = task('m', { mentorId: 'm1' })
  it('is taken: not offered to students and not listed as unassigned', () => {
    expect(isTaken(mine)).toBe(true)
    expect(isOpenFor(mine, ['Software'], statuses)).toBe(false)
    expect(isOpenFor(task('free'), ['Software'], statuses)).toBe(true)
    expect(needsYou([mine, task('free')], statuses, '2026-12-28').unassigned.map((x) => x.id)).toEqual(['free'])
    expect(filterTasksByAssignee([mine, task('free')], 'none').map((x) => x.id)).toEqual(['free'])
  })
  it('can be filtered by its mentor', () => {
    expect(assigneeOptions([mine], students, mentors)).toEqual({ people: [{ id: 'm:m1', fullName: 'Avi' }], hasUnassigned: false })
    expect(filterTasksByAssignee([mine, task('free')], 'm:m1')).toEqual([mine])
  })
  it('changes none of the student or team numbers', () => {
    const own = [task('a', { assigneeId: 's1' }), task('b', { assigneeId: 's1', statusId: 'done', completedAt: '2026-12-27T00:00:00Z' }), task('free')]
    const mentorTasks = [
      task('m-late', { mentorId: 'm1', dueDate: '2026-12-01' }),
      task('m-done', { mentorId: 'm1', statusId: 'done', completedAt: '2026-12-26T00:00:00Z' }),
    ]
    const { byMentor, ...withThem } = taskStats([...own, ...mentorTasks], statuses, now)
    const { byMentor: none, ...without } = taskStats(own, statuses, now)
    expect(withThem).toEqual(without)
    expect(none).toEqual({})
    expect(byMentor).toEqual({ m1: { open: 1, done: 1, recent: 1, overdue: 1 } })
    expect(taskStreaksByStudent([...own, ...mentorTasks], statuses, 14, now)).toEqual(taskStreaksByStudent(own, statuses, 14, now))
    expect(workloadRows([...own, ...mentorTasks], statuses, students, '2026-12-28')).toEqual(workloadRows(own, statuses, students, '2026-12-28'))
  })
})

describe('the mentors list', () => {
  const row = (id, name) => ({ id, name })
  it('keeps a removed mentor, marked, and drops empty rows', () => {
    expect(mergeMentors([row('a', 'Avi'), row('b', 'Noa')], [row('a', ' Avi K '), row('c', ' ')])).toEqual([row('a', 'Avi K'), { ...row('b', 'Noa'), removed: true }])
  })
  it('brings a removed mentor back when the same name is added', () => {
    expect(mergeMentors([{ ...row('b', 'Noa'), removed: true }], [row('new', 'noa')])).toEqual([row('b', 'noa')])
  })
})
