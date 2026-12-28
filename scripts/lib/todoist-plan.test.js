import { describe, expect, it } from 'vitest'
import { planSync, WAITING_LABEL } from './todoist-plan.mjs'
import { parseIcs } from './ics.mjs'

const statuses = [{ id: 'todo' }, { id: 'done', done: true }]
const students = [{ id: 's1', fullName: 'Dana Levi' }, { id: 's2', fullName: 'Noa Cohen' }]
const task = { id: '9', content: 'Wire the board', labels: [], section_id: 'e', responsible_uid: 'u', due: { date: '2027-01-12' } }
const base = { tasks: [task], sections: [{ id: 'e', name: 'אלקטרוניקה' }], people: [{ id: 'u', name: 'Lead' }], students, statuses, docs: [], divisionBySection: { אלקטרוניקה: 'Electronics' } }
const synced = (over = {}) => ({ ...planSync(base).writes[0].data, id: 'td-9', ...over })
const run = (labels, docOver) => planSync({ ...base, tasks: [{ ...task, labels }], docs: [synced(docOver)] })

const nothing = { writes: [], deletes: [], todoist: [], creates: [] }

describe('planSync', () => {
  it('brings a new task in with its lead and division', () => {
    const [{ id, data }] = planSync(base).writes
    expect(id).toBe('td-9')
    expect(data).toMatchObject({ division: 'Electronics', leadName: 'Lead', assigneeId: '', dueDate: '2027-01-12' })
  })
  it('does nothing when both sides agree', () => {
    expect(run([], {})).toEqual(nothing)
  })
  it('does nothing when Firestore returns the same fields in another order', () => {
    const fields = { priority: 'normal', dueDate: '2027-01-12', description: '', title: 'Wire the board' }
    expect(run([], { sync: { fields, done: false, waiting: false, studentId: '' } })).toEqual(nothing)
  })
  it('sends a claim made in AttendX to Todoist, keeping other labels', () => {
    expect(run(['urgent'], { assigneeId: 's1' }).todoist).toEqual([{ type: 'labels', taskId: '9', labels: ['urgent', 'Dana Levi'] }])
  })
  it('lets the lead move the task to another student', () => {
    const plan = run(['Noa Cohen'], { assigneeId: 's1', sync: { studentId: 's1' } })
    expect(plan.writes[0].data.assigneeId).toBe('s2')
    expect(plan.todoist).toEqual([])
  })
  it('starts over when the lead gives it to someone else, not when a student takes it', () => {
    const moved = planSync({ ...base, statuses: [{ id: 'todo' }, { id: 'doing' }, { id: 'done', done: true }], tasks: [{ ...task, labels: ['Noa Cohen'] }], docs: [synced({ assigneeId: 's1', statusId: 'doing', sync: { studentId: 's1' } })] })
    expect(moved.writes[0].data).toMatchObject({ assigneeId: 's2', statusId: 'todo' })
    const taken = planSync({ ...base, statuses: [{ id: 'todo' }, { id: 'doing' }, { id: 'done', done: true }], docs: [synced({ assigneeId: 's1', statusId: 'doing' })] })
    expect(taken.writes[0].data).toMatchObject({ assigneeId: 's1', statusId: 'doing' })
  })
  it('flags a finish request, and clears it when the lead removes the label', () => {
    const claimed = { assigneeId: 's1', sync: { studentId: 's1', waiting: false } }
    expect(run(['Dana Levi'], { ...claimed, doneRequested: true }).todoist[0].labels).toContain(WAITING_LABEL)
    const back = run(['Dana Levi'], { assigneeId: 's1', doneRequested: true, sync: { studentId: 's1', waiting: true } })
    expect(back.writes[0].data.doneRequested).toBe(false)
  })
  it('closes a task approved in AttendX, and reopens one reopened in Todoist', () => {
    expect(run([], { statusId: 'done' }).todoist).toEqual([{ type: 'close', taskId: '9' }])
    expect(run([], { statusId: 'done', sync: { studentId: '', done: true } }).writes[0].data.statusId).toBe('todo')
  })
  it('names the task a subtask belongs to, also after that task is finished', () => {
    const sub = { ...task, id: '10', content: 'Calibrate', parent_id: '9' }
    const doc = { ...planSync({ ...base, tasks: [task, sub] }).writes[1].data, id: 'td-10' }
    expect(doc).toMatchObject({ parentTitle: 'Wire the board', parentTodoistId: '9' })
    expect(planSync({ ...base, tasks: [sub], docs: [doc] }).writes).toEqual([])
  })
  it('marks completed tasks done and removes deleted ones', () => {
    const doc = synced()
    expect(planSync({ ...base, tasks: [], docs: [doc], gone: { 9: 'done' } }).writes[0].data.statusId).toBe('done')
    expect(planSync({ ...base, tasks: [], docs: [doc], gone: { 9: 'deleted' } }).deletes).toEqual(['td-9'])
  })
})

describe('parseIcs', () => {
  it('reads all-day and timed events as whole days', () => {
    const ics = ['BEGIN:VEVENT', 'SUMMARY:Field', 'DTSTART;VALUE=DATE:20270110', 'DTEND;VALUE=DATE:20270113', 'END:VEVENT', 'BEGIN:VEVENT', 'SUMMARY:Kickoff', 'DTSTART:20270109T140000Z', 'DTEND:20270109T220000Z', 'END:VEVENT'].join('\r\n')
    expect(parseIcs(ics)).toEqual([{ title: 'Kickoff', start: '2027-01-09', end: '2027-01-09' }, { title: 'Field', start: '2027-01-10', end: '2027-01-12' }])
  })
})

describe('edits made in AttendX', () => {
  const edit = (docOver, taskOver) => planSync({ ...base, tasks: [{ ...task, ...taskOver }], docs: [synced(docOver)] })
  it('go to Todoist, and are what both agree on next time', () => {
    const plan = edit({ title: 'Wire both boards', description: 'Use 12 AWG', dueDate: '2027-01-20', priority: 'high' })
    expect(plan.todoist).toEqual([{ type: 'fields', taskId: '9', fields: { content: 'Wire both boards', description: 'Use 12 AWG', due_date: '2027-01-20', priority: 4 } }])
    const now = { ...task, content: 'Wire both boards', description: 'Use 12 AWG', due: { date: '2027-01-20' }, priority: 4 }
    expect(planSync({ ...base, tasks: [now], docs: [{ id: 'td-9', ...plan.writes[0].data }] })).toEqual(nothing)
  })
  it('lose to an edit made in Todoist, one field at a time', () => {
    const plan = edit({ title: 'From AttendX', dueDate: '2027-01-20' }, { content: 'From Todoist' })
    expect(plan.writes[0].data).toMatchObject({ title: 'From Todoist', dueDate: '2027-01-20' })
    expect(plan.todoist).toEqual([{ type: 'fields', taskId: '9', fields: { due_date: '2027-01-20' } }])
  })
  it('can take the date off, but never an empty title', () => {
    expect(edit({ title: ' ', dueDate: '' }).todoist).toEqual([{ type: 'fields', taskId: '9', fields: { due_date: null } }])
  })
  it("leave a repeating Todoist task's date alone", () => {
    const plan = edit({ dueDate: '2027-01-20' }, { due: { date: '2027-01-12', is_recurring: true } })
    expect(plan.todoist).toEqual([])
    expect(plan.writes[0].data.dueDate).toBe('2027-01-12')
  })
  it('keep a low priority, which Todoist does not have', () => {
    const low = edit({ priority: 'low' })
    expect(low.todoist).toEqual([])
    const doc = { id: 'td-9', ...low.writes[0].data }
    expect(doc.priority).toBe('low')
    expect(planSync({ ...base, docs: [doc] })).toEqual(nothing)
    expect(planSync({ ...base, docs: [{ ...doc, priority: 'high' }] }).todoist[0].fields).toEqual({ priority: 4 })
  })
  it('are not guessed at for tasks synced before edits were remembered', () => {
    const plan = edit({ title: 'Old', sync: { studentId: '', waiting: false, done: false } })
    expect(plan.todoist).toEqual([])
    expect(plan.writes[0].data.title).toBe('Wire the board')
  })
})

describe('tasks made in AttendX', () => {
  const mine = { id: 'abc', title: 'Fix the DRO', description: '', assigneeId: 's1', startDate: '2026-12-24', dueDate: '2026-12-24', priority: 'normal', statusId: 'doing', division: 'Mechanics', project: '' }
  const added = (over) => planSync({ ...base, tasks: [], own: [{ ...mine, ...over }] }).creates
  const statuses3 = [{ id: 'todo' }, { id: 'doing' }, { id: 'done', done: true }]
  // As the next round sees it: linked, and listed by Todoist.
  const linked = { ...mine, ...added()[0]?.data, todoistId: '50' }
  const there = { id: '50', content: 'Fix the DRO', labels: ['Dana Levi'], priority: 1, due: { date: '2026-12-24' } }
  const next = (taskOver, docOver) => planSync({ ...base, statuses: statuses3, tasks: [{ ...there, ...taskOver }], docs: [{ ...linked, ...docOver }] })

  it('are added to Todoist with their student and date', () => {
    expect(added()).toMatchObject([{ id: 'abc', task: { content: 'Fix the DRO', labels: ['Dana Levi'], due_date: '2026-12-24', priority: 1 } }])
    expect(added({ project: 'אלקטרוניקה' })[0].task.section_id).toBe('e')
    expect(added({ dueDate: '' })[0].task).not.toHaveProperty('due_date')
  })
  it('stay in AttendX when finished, repeating or without a title', () => {
    expect(added({ statusId: 'done' })).toEqual([])
    expect(added({ repeat: 'weekly' })).toEqual([])
    expect(added({ title: '  ' })).toEqual([])
  })
  it('keep their id, status and division once linked, and are not added again', () => {
    const plan = next()
    expect(plan).toMatchObject({ todoist: [], creates: [], deletes: [] })
    expect(plan.writes.every((w) => w.id === 'abc' && !w.isNew)).toBe(true)
    expect({ ...linked, ...plan.writes[0]?.data }).toMatchObject({ statusId: 'doing', division: 'Mechanics', assigneeId: 's1' })
    expect(planSync({ ...base, statuses: statuses3, tasks: [there], docs: [{ ...linked, ...plan.writes[0]?.data }] })).toEqual(nothing)
  })
  it('are linked to the same task already in Todoist, filling in what it lacks', () => {
    const plan = planSync({ ...base, statuses: statuses3, tasks: [{ ...there, labels: [], due: null }], own: [mine] })
    expect(plan.creates).toEqual([])
    expect(plan.writes).toMatchObject([{ id: 'abc', isNew: false, data: { source: 'todoist', origin: 'attendx', todoistId: '50', statusId: 'doing', dueDate: '2026-12-24' } }])
    expect(plan.todoist).toEqual([{ type: 'labels', taskId: '50', labels: ['Dana Levi'] }, { type: 'fields', taskId: '50', fields: { due_date: '2026-12-24' } }])
  })
  it('link two of the same name to two tasks', () => {
    const plan = planSync({ ...base, statuses: statuses3, tasks: [there], own: [mine, { ...mine, id: 'def' }] })
    expect(plan.writes.map((w) => w.id)).toEqual(['abc'])
    expect(plan.creates.map((c) => c.id)).toEqual(['def'])
  })
  it('move their start along when Todoist moves the date', () => {
    expect(next({ due: { date: '2026-12-30' } }).writes[0].data).toMatchObject({ startDate: '2026-12-30', dueDate: '2026-12-30' })
    const long = { startDate: '2026-12-20' }
    expect(next({ due: { date: '2026-12-30' } }, long).writes[0].data).not.toHaveProperty('startDate')
    expect(next({ due: { date: '2026-12-18' } }, long).writes[0].data.startDate).toBe('2026-12-18')
  })
  it('are closed in Todoist when finished here, and done here when closed there', () => {
    expect(next({}, { statusId: 'done' }).todoist).toEqual([{ type: 'close', taskId: '50' }])
    const plan = planSync({ ...base, statuses: statuses3, tasks: [], docs: [linked], gone: { 50: 'done' } })
    expect(plan.writes).toMatchObject([{ id: 'abc', data: { statusId: 'done' } }])
  })
})

describe("a mentor's task", () => {
  const own = { id: 'abc', title: 'Sign the safety form', statusId: 'todo', assigneeId: '', mentorId: 'm1' }
  it('is added to Todoist with nobody marked as doing it', () => {
    const [created] = planSync({ ...base, tasks: [], own: [own] }).creates
    expect(created.task.labels).toEqual([])
    expect(created.data).not.toHaveProperty('mentorId')
  })
  it('keeps its mentor when Todoist changes something else', () => {
    const doc = synced({ mentorId: 'm1' })
    expect(planSync({ ...base, docs: [doc] })).toEqual(nothing)
    const [{ data }] = planSync({ ...base, tasks: [{ ...task, content: 'New name' }], docs: [doc] }).writes
    expect({ ...doc, ...data }).toMatchObject({ title: 'New name', mentorId: 'm1', assigneeId: '', leadName: 'Lead' })
  })
})
