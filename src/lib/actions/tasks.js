import { doc, updateDoc } from 'firebase/firestore'
import { auth, db } from '../../firebase'
import { deleteCalendarEvent, ensureGoogleCalendarToken } from '../googleCalendar'
import { ownerName, ownerValue } from '../mentors'
import { EMPTY_TASK, addTaskComment, decideTaskRequest as writeTaskRequestDecision, describeChange, historyUnion, moveTask, saveTaskStatuses, spawnNextOccurrence, writeTask } from '../tasks'
import { syncDocCalendarEvent } from './calendar'
import { logChange } from './core'
import { trashAndDelete } from './trash'

// Tasks (see tasks.js): admin-side writes, each with a change-log entry.
// Task leads do the same through communityDb (see MyTasks.jsx).
//
// A task with a date lands on the team's Google Calendar like events do (all
// day; a start-to-due range is one multi-day entry). That sync only happens
// here, in an admin's browser, so `calendarSynced` remembers which version of
// the task the calendar last got - syncStaleTaskCalendars catches up whatever
// a task lead changed since.
//
// Todoist's tasks are not copied to the calendar - it already has the plan.
// Ones made here still are, also once the sync has added them to Todoist.
const staysOffCalendar = (task) => task.source === 'todoist' && task.origin !== 'attendx'
const taskCalendarKey = (task) => [task.title, task.startDate || '', task.dueDate || '', ownerValue(task), task.division || ''].join('|')

function taskCalendarArgs(task, assigneeName) {
  const date = task.startDate || task.dueDate || ''
  const endDate = task.dueDate && task.dueDate >= date ? task.dueDate : date
  return {
    title: `Task: ${task.title}`,
    date,
    endDate,
    description: [assigneeName && `Assigned to ${assigneeName}`, task.division && `Division: ${task.division}`].filter(Boolean).join('\n'),
    previousEventId: task.googleCalendarEventId,
  }
}

// false when nobody has connected Google Calendar in this session (nothing
// was synced, so the task stays marked as stale), true otherwise.
async function syncTaskCalendar(teamId, task, assigneeName) {
  if (staysOffCalendar(task)) return true
  if (!(await ensureGoogleCalendarToken())) return false
  const ref = doc(db, 'teams', teamId, 'tasks', task.id)
  const ok = await syncDocCalendarEvent(ref, taskCalendarArgs(task, assigneeName))
  const key = taskCalendarKey(task)
  if (ok && key !== task.calendarSynced) await updateDoc(ref, { calendarSynced: key })
  return ok
}

export async function createTask(teamId, task, assigneeName) {
  const [ref] = await Promise.all([
    writeTask(db, teamId, null, task, auth.currentUser?.uid || ''),
    logChange(teamId, 'task', 'create', `Added task "${task.title}"`),
  ])
  await syncTaskCalendar(teamId, { ...task, id: ref.id }, assigneeName)
  return ref.id
}

// Turns the placeholders for tasks that did not exist yet (see pendingTask in
// lib/sessionTasks.js) into real tasks, in the first status and - when the
// meeting is for one division - that division, and returns the list as it is
// stored on the meeting: { id, title } each.
export async function createPendingTasks(teamId, entries, { statusId, division }) {
  const saved = []
  for (const entry of entries) {
    if (!entry.isNew) {
      saved.push({ id: entry.id, title: entry.title })
      continue
    }
    const id = await createTask(teamId, { ...EMPTY_TASK, title: entry.title, statusId, division: division && division !== 'all' ? division : '' }, '')
    saved.push({ id, title: entry.title })
  }
  return saved
}

// `previous` is the task as it was (it carries the linked calendar event).
const adminName = () => auth.currentUser?.displayName || auth.currentUser?.email || 'Admin'

// `ctx` ({ statuses, students, mentors }) lets the change be written into the task's
// history ("Status: To do → Doing").
export async function updateTask(teamId, previous, task, assigneeName, ctx) {
  const change = ctx ? describeChange(previous, task, ctx) : ''
  await Promise.all([
    writeTask(db, teamId, previous.id, change ? { ...task, history: historyUnion(adminName(), change) } : task, auth.currentUser?.uid || ''),
    logChange(teamId, 'task', 'update', `Updated task "${task.title}"`),
  ])
  await syncTaskCalendar(teamId, { ...previous, ...task }, assigneeName)
}

// A finished repeating task: create its next copy (see spawnNextOccurrence).
export async function spawnRecurringTask(teamId, task, firstStatusId, students, mentors) {
  const created = await spawnNextOccurrence(db, teamId, task, firstStatusId, auth.currentUser?.uid || '')
  if (!created) return null
  await logChange(teamId, 'task', 'create', `Added next "${task.title}" (repeating task)`)
  await syncTaskCalendar(teamId, created, ownerName(created, students, mentors))
  return created
}

export function decideTaskRequest(teamId, request, decision, reason = '') {
  return Promise.all([
    writeTaskRequestDecision(db, teamId, request.id, decision, auth.currentUser?.uid || '', reason),
    logChange(teamId, 'task', 'update', `${decision === 'accepted' ? 'Accepted' : 'Declined'} task request "${request.title}"`),
  ])
}

export function commentOnTask(teamId, taskId, text) {
  const user = auth.currentUser
  return addTaskComment(db, teamId, taskId, text, user?.displayName || user?.email || 'Admin', user?.uid || '')
}

export function setTaskStatus(teamId, task, statusName, statusId, extra = {}) {
  return Promise.all([
    moveTask(db, teamId, task.id, statusId, auth.currentUser?.uid || '', { doneRequested: false, history: historyUnion(adminName(), `Moved to ${statusName}`), ...extra }),
    logChange(teamId, 'task', 'update', `Moved task "${task.title}" to ${statusName}`),
  ])
}

export async function deleteTask(teamId, task) {
  const entry = await trashAndDelete(teamId, 'task', doc(db, 'teams', teamId, 'tasks', task.id), task.title, `Deleted task "${task.title}"`)
  await deleteCalendarEvent(task.googleCalendarEventId)
  return entry
}

export function updateTaskStatuses(teamId, statuses) {
  return Promise.all([saveTaskStatuses(db, teamId, statuses), logChange(teamId, 'task', 'update', 'Updated task statuses')])
}

// Tasks whose calendar entry is out of date (changed by a task lead, or made
// while nobody was connected) - what the Tasks page asks to catch up on.
export function staleCalendarTasks(tasks) {
  return tasks.filter((t) => !staysOffCalendar(t) && (t.startDate || t.dueDate || t.googleCalendarEventId) && taskCalendarKey(t) !== t.calendarSynced)
}

// One at a time, like syncAllDatesToCalendar (Google rate-limits bursts).
export async function syncStaleTaskCalendars(teamId, tasks, students, mentors) {
  for (const task of staleCalendarTasks(tasks)) {
    const name = ownerName(task, students, mentors)
    if (!(await syncTaskCalendar(teamId, task, name))) return
  }
}
