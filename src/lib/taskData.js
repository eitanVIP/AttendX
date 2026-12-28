import { collection, doc, onSnapshot, query, where } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { t } from './i18n'
import { todayISO } from './calc/dates'

// The task helpers the student area's header needs (the "due soon" badge on
// the Tasks tab, see StudentLayout.jsx) - kept apart from tasks.js so they
// load with the first screen without the rest of the task code. tasks.js
// re-exports everything here, so other code imports from there as before.

export const DEFAULT_TASK_STATUSES = [
  { id: 'todo', name: 'To do' },
  { id: 'doing', name: 'Doing' },
  { id: 'done', name: 'Done', done: true },
]

export function taskStatuses(settings) {
  const list = settings?.statuses
  return Array.isArray(list) && list.length > 0 ? list : DEFAULT_TASK_STATUSES.map((s) => ({ ...s, name: t(s.name) }))
}

// The colour of a status on the board and in the list, like Monday's status
// labels: grey for the first ("not started"), green for a finished one, red
// for a blocked one, and the in-between ones orange, purple, blue in turn.
const MIDDLE_COLORS = ['#f59e0b', '#8b5cf6', '#0ea5e9', '#ec4899']
export function statusColor(status, statuses) {
  if (!status) return '#9ca3af'
  if (status.done) return '#16a34a'
  if (status.blocked) return '#dc2626'
  const index = statuses.findIndex((s) => s.id === status.id)
  if (index <= 0) return '#9ca3af'
  const middle = statuses.slice(1, index).filter((s) => !s.done && !s.blocked).length
  return MIDDLE_COLORS[middle % MIDDLE_COLORS.length]
}

// A task whose status was deleted (or is unset) shows in the first column.
export function statusOf(task, statuses) {
  return statuses.find((s) => s.id === task.statusId) || statuses[0]
}

// Whole-day arithmetic on ISO dates (UTC, so daylight saving can't skew it).
export const toUTC = (iso) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
export function daysBetween(fromISO, toISO) {
  return Math.round((toUTC(toISO) - toUTC(fromISO)) / 86400000)
}
export function addDays(iso, days) {
  const d = new Date(toUTC(iso) + days * 86400000)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

// A student's unfinished tasks that are overdue or fall (end, or start when
// there is no end) within the next `days` days, soonest first.
export function dueSoon(tasks, statuses, studentId, today = todayISO(), days = 7) {
  const horizon = addDays(today, days)
  return tasks
    .filter((t) => t.assigneeId === studentId && !statusOf(t, statuses).done)
    .filter((t) => {
      const end = t.dueDate || t.startDate
      return end && end <= horizon
    })
    .sort((a, b) => (a.dueDate || a.startDate).localeCompare(b.dueDate || b.startDate))
}

// Live tasks plus the status list and the mentors tasks can be given to (see
// mentors.js; not loaded with `onlyAssigneeId`). `onlyAssigneeId` limits the query to one
// student's tasks (what a plain student sees), so they don't download the
// whole team's.
export function useTaskData(database, teamId, onlyAssigneeId) {
  const [tasks, setTasks] = useState([])
  const [settings, setSettings] = useState(null)
  const [mentors, setMentors] = useState([])
  const [ready, setReady] = useState({ tasks: false, settings: false, mentors: false })

  useEffect(() => {
    if (!teamId) return
    const base = collection(database, 'teams', teamId, 'tasks')
    const source = onlyAssigneeId ? query(base, where('assigneeId', '==', onlyAssigneeId)) : base
    const mark = (key) => setReady((r) => ({ ...r, [key]: true }))
    const unsubTasks = onSnapshot(
      source,
      (snap) => {
        setTasks(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
        mark('tasks')
      },
      () => mark('tasks')
    )
    const unsubSettings = onSnapshot(
      doc(database, 'teams', teamId, 'settings', 'tasks'),
      (snap) => {
        setSettings(snap.exists() ? snap.data() : null)
        mark('settings')
      },
      () => mark('settings')
    )
    const unsubMentors = onlyAssigneeId
      ? null
      : onSnapshot(
          doc(database, 'teams', teamId, 'settings', 'mentors'),
          (snap) => {
            setMentors(snap.data()?.mentors || [])
            mark('mentors')
          },
          () => mark('mentors')
        )
    return () => {
      unsubTasks()
      unsubSettings()
      unsubMentors?.()
    }
  }, [database, teamId, onlyAssigneeId])

  return { tasks, statuses: taskStatuses(settings), mentors, loading: !(ready.tasks && ready.settings && (onlyAssigneeId || ready.mentors)) }
}
