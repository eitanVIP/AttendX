import { describe, expect, it } from 'vitest'
import { startStatusId, studentTasks } from './studentTasks'

const statuses = [{ id: 'todo' }, { id: 'done', done: true }]

describe('startStatusId', () => {
  const list = [{ id: 'todo' }, { id: 'stuck', blocked: true }, { id: 'doing' }, { id: 'done', done: true }]
  it('is the first working status, only for a task not started yet', () => {
    expect(startStatusId({ statusId: 'todo' }, list)).toBe('doing')
    expect(startStatusId({}, list)).toBe('doing')
    expect(startStatusId({ statusId: 'stuck' }, list)).toBe('')
    expect(startStatusId({ statusId: 'todo' }, statuses)).toBe('')
  })
})

describe('studentTasks', () => {
  it('keeps own tasks and unclaimed ones in the student\'s divisions', () => {
    const tasks = [
      { id: 'mine', assigneeId: 's1', division: 'Software' },
      { id: 'open', assigneeId: '', division: 'Electronics' },
      { id: 'taken', assigneeId: 's2', division: 'Electronics' },
      { id: 'other', assigneeId: '', division: 'Software' },
      { id: 'general', assigneeId: '', division: '' },
      { id: 'finished', assigneeId: '', division: 'Electronics', statusId: 'done' },
    ]
    expect(studentTasks(tasks, 's1', ['Electronics'], statuses).map((t) => t.id)).toEqual(['mine', 'open'])
  })
})
