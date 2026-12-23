import { describe, expect, it } from 'vitest'
import { planSync, WAITING_LABEL } from './todoist-plan.mjs'
import { parseIcs } from './ics.mjs'

const statuses = [{ id: 'todo' }, { id: 'done', done: true }]
const students = [{ id: 's1', fullName: 'Dana Levi' }, { id: 's2', fullName: 'Noa Cohen' }]
const task = { id: '9', content: 'Wire the board', labels: [], section_id: 'e', responsible_uid: 'u', due: { date: '2027-01-12' } }
const base = { tasks: [task], sections: [{ id: 'e', name: 'אלקטרוניקה' }], people: [{ id: 'u', name: 'Lead' }], students, statuses, docs: [], divisionBySection: { אלקטרוניקה: 'Electronics' } }
const synced = (over = {}) => ({ ...planSync(base).writes[0].data, id: 'td-9', ...over })
const run = (labels, docOver) => planSync({ ...base, tasks: [{ ...task, labels }], docs: [synced(docOver)] })

describe('planSync', () => {
  it('brings a new task in with its lead and division', () => {
    const [{ id, data }] = planSync(base).writes
    expect(id).toBe('td-9')
    expect(data).toMatchObject({ division: 'Electronics', leadName: 'Lead', assigneeId: '', dueDate: '2027-01-12' })
  })
  it('does nothing when both sides agree', () => {
    expect(run([], {})).toEqual({ writes: [], deletes: [], todoist: [] })
  })
  it('does nothing when Firestore returns the same fields in another order', () => {
    expect(run([], { sync: { done: false, waiting: false, studentId: '' } })).toEqual({ writes: [], deletes: [], todoist: [] })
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
    expect(doc.parentTitle).toBe('Wire the board')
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
