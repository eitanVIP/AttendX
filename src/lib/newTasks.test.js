import { describe, expect, it } from 'vitest'
import { readSeen, unseenTasks, writeSeen } from './newTasks'

const memory = () => {
  const map = new Map()
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, v) }
}
const statuses = [{ id: 'todo' }, { id: 'done', done: true }]
const tasks = [
  { id: 'a', assigneeId: 'me', statusId: 'todo' },
  { id: 'b', assigneeId: 'me', statusId: 'todo' },
  { id: 'c', assigneeId: 'me', statusId: 'done' },
  { id: 'd', assigneeId: 'other', statusId: 'todo' },
]

describe('unseenTasks', () => {
  it('lists my unfinished tasks I have not seen', () => {
    expect(unseenTasks(tasks, statuses, 'me', ['a']).map((t) => t.id)).toEqual(['b'])
  })

  it('says nothing on a device that has never looked', () => {
    expect(unseenTasks(tasks, statuses, 'me', null)).toEqual([])
  })
})

describe('seen list storage', () => {
  it('remembers per team and student', () => {
    const storage = memory()
    expect(readSeen(storage, 't1', 'me')).toBe(null)
    writeSeen(storage, 't1', 'me', ['a', 'a', 'b'])
    expect(readSeen(storage, 't1', 'me')).toEqual(['a', 'b'])
    expect(readSeen(storage, 't1', 'other')).toBe(null)
    expect(readSeen(storage, 't2', 'me')).toBe(null)
  })

  it('copes with broken or blocked storage', () => {
    const storage = memory()
    storage.setItem('attendx.seenTasks.t1.me', '{not json')
    expect(readSeen(storage, 't1', 'me')).toBe(null)
    const blocked = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
    expect(readSeen(blocked, 't1', 'me')).toBe(null)
    expect(() => writeSeen(blocked, 't1', 'me', ['a'])).not.toThrow()
  })
})
