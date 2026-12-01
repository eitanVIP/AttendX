import { describe, expect, it } from 'vitest'
import { DEFAULT_TASK_STATUSES } from './tasks'
import { newTaskTitle, pendingTask, taskChoices, taskSnapshot, tasksDoneLabel } from './sessionTasks'
import { mainTasksSummary, sessionAudience, sessionBody, sessionTitle } from './sessionTitle'

const tasks = [
  { id: 'a', title: 'Wire the panel', statusId: 'doing' },
  { id: 'b', title: 'Cut the plates', statusId: 'done' },
  { id: 'c', title: 'Fix the intake', statusId: 'todo' },
  { id: 'd', title: 'Order bolts', statusId: 'todo' },
]

describe('taskChoices', () => {
  it('offers open tasks before finished ones, each group by title', () => {
    expect(taskChoices(tasks, DEFAULT_TASK_STATUSES, [], '').map((x) => x.id)).toEqual(['c', 'd', 'a', 'b'])
  })

  it('leaves out tasks already chosen', () => {
    expect(taskChoices(tasks, DEFAULT_TASK_STATUSES, ['c', 'a'], '').map((x) => x.id)).toEqual(['d', 'b'])
  })

  it('filters by the search text, ignoring case', () => {
    expect(taskChoices(tasks, DEFAULT_TASK_STATUSES, [], 'THE').map((x) => x.id)).toEqual(['c', 'a', 'b'])
  })

  it('stops at the limit', () => {
    expect(taskChoices(tasks, DEFAULT_TASK_STATUSES, [], '', 2)).toHaveLength(2)
  })
})

describe('task snapshots and labels', () => {
  it('copies just the id and title', () => {
    expect(taskSnapshot({ id: 'a', title: 'Wire the panel', statusId: 'doing', assigneeId: 'x' })).toEqual({ id: 'a', title: 'Wire the panel' })
  })

  it('keeps the English title when the task has one', () => {
    expect(taskSnapshot({ id: 'a', title: 'חיווט', titleEn: 'Wiring', statusId: 'doing' })).toEqual({ id: 'a', title: 'חיווט', titleEn: 'Wiring' })
  })

  it('says how many tasks were done', () => {
    expect(tasksDoneLabel(1)).toBe('1 task done')
    expect(tasksDoneLabel(3)).toBe('3 tasks done')
  })
})

describe('meeting titles', () => {
  it('is General for everyone and the division name otherwise', () => {
    expect(sessionAudience({ targetDivision: 'all' })).toBe('General')
    expect(sessionAudience({})).toBe('General')
    expect(sessionAudience({ targetDivision: 'Mechanics' })).toBe('Mechanics')
  })

  it('puts who it is for before the description', () => {
    expect(sessionTitle({ targetDivision: 'all', name: 'Weekly meeting' })).toBe('General: Weekly meeting')
    expect(sessionTitle({ targetDivision: 'Electrical', name: 'Wiring day' })).toBe('Electrical: Wiring day')
  })

  it('does not repeat a prefix that was already typed', () => {
    expect(sessionTitle({ targetDivision: 'Mechanics', name: 'mechanics: weekly' })).toBe('mechanics: weekly')
  })

  it('summarises the first two tasks and counts the rest', () => {
    expect(mainTasksSummary([{ title: 'A' }, { title: 'B' }, { title: 'C' }, { title: 'D' }])).toBe('A, B +2 more')
    expect(mainTasksSummary([{ title: 'A' }, { title: 'B' }])).toBe('A, B')
    expect(mainTasksSummary([])).toBe('')
    expect(mainTasksSummary(undefined)).toBe('')
  })

  it('uses the main tasks as the name when the meeting is set to, and they are recorded', () => {
    const session = { targetDivision: 'Mechanics', name: 'Build day', nameFromTasks: true, tasksDone: [{ id: 'a', title: 'Cut the plates' }] }
    expect(sessionTitle(session)).toBe('Mechanics: Cut the plates')
  })

  it('falls back to the description until tasks are recorded', () => {
    expect(sessionBody({ name: 'Build day', nameFromTasks: true, tasksDone: [] })).toBe('Build day')
  })

  it('keeps the description when it is not set to use the tasks', () => {
    expect(sessionBody({ name: 'Build day', tasksDone: [{ id: 'a', title: 'Cut the plates' }] })).toBe('Build day')
  })

  it('shows the tasks when there is no description at all, and Meeting when there is nothing', () => {
    expect(sessionBody({ name: '', tasksDone: [{ id: 'a', title: 'Cut the plates' }] })).toBe('Cut the plates')
    expect(sessionBody({ name: '  ' })).toBe('Meeting')
  })

  it('shows a division typed in Hebrew by its English name in English mode, but not in the log', () => {
    expect(sessionTitle({ targetDivision: 'מכאניקה', name: 'Build day' }, (text) => text)).toBe('Mechanics: Build day')
    expect(sessionTitle({ targetDivision: 'מכאניקה', name: 'Build day' })).toBe('מכאניקה: Build day')
  })

  it('does not repeat a division prefix typed in Hebrew', () => {
    expect(sessionTitle({ targetDivision: 'מכאניקה', name: 'מכאניקה: תגבור' }, (text) => text)).toBe('מכאניקה: תגבור')
  })

  it('names a meeting by its English description in English mode, but not in the log', () => {
    const session = { targetDivision: 'all', name: 'פגישה שבועית', nameEn: 'Weekly meeting' }
    expect(sessionTitle(session, (text) => text)).toBe('General: Weekly meeting')
    expect(sessionTitle(session)).toBe('General: פגישה שבועית')
  })

  it('uses the English titles of the tasks done in the meeting name', () => {
    const session = { name: 'x', nameFromTasks: true, tasksDone: [{ id: 'a', title: 'חיווט', titleEn: 'Wiring' }] }
    expect(sessionTitle(session, (text) => text)).toBe('General: Wiring')
  })

  it('can say General in another language', () => {
    const he = (text) => ({ General: 'כללי' })[text] ?? text
    expect(sessionTitle({ name: 'x' }, he)).toBe('כללי: x')
  })
})

describe('tagging a task that does not exist yet', () => {
  it('makes a placeholder marked as new, with a title and an id that cannot clash with a real task', () => {
    const entry = pendingTask('  Paint the bumpers ')
    expect(entry).toMatchObject({ title: 'Paint the bumpers', isNew: true })
    expect(entry.id.startsWith('new:')).toBe(true)
  })

  it('offers to create what was typed when no task has that name', () => {
    expect(newTaskTitle('Paint the bumpers', tasks, [])).toBe('Paint the bumpers')
  })

  it('does not offer to create a name that already exists, in any case', () => {
    expect(newTaskTitle('fix the INTAKE roller', [{ id: 'x', title: 'Fix the intake roller' }], [])).toBe('')
  })

  it('does not offer to create something already chosen, or when nothing is typed', () => {
    expect(newTaskTitle('Paint', tasks, [{ id: 'new:1', title: 'Paint' }])).toBe('')
    expect(newTaskTitle('   ', tasks, [])).toBe('')
  })
})
