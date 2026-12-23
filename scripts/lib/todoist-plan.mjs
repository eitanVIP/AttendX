import { isDeepStrictEqual } from 'node:util'

// Decides what has to change so Todoist and AttendX agree. Pure (no network),
// so the rules can be tested - scripts/todoist-sync.mjs does the reading and
// writing.
//
// Todoist is where the leads work, so it owns a task's title, date, section and
// responsible lead. Three things travel both ways: which student does it (a
// label with the student's name), "waiting for approval" (a label) and done.
// For those, `sync` on the AttendX task remembers what both sides agreed on
// last time: whichever side differs from it is the one that changed. When both
// changed, Todoist wins.
export const WAITING_LABEL = 'ממתין לאישור'
export const docId = (todoistId) => `td-${todoistId}`

const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase()

export function dueDay(due, timeZone = 'Asia/Jerusalem') {
  const value = due?.date || ''
  // A date-time ending in Z is UTC; anything else is already the local day.
  if (!value.endsWith('Z')) return value.slice(0, 10)
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(value))
}

export function planSync({ tasks, sections, people, docs, students, statuses, divisionBySection = {}, divisions = [], gone = {} }) {
  const writes = []
  const deletes = []
  const todoist = []
  const studentByName = new Map(students.map((s) => [norm(s.fullName), s]))
  const studentById = new Map(students.map((s) => [s.id, s]))
  const firstStatus = statuses[0].id
  const doneStatus = statuses.find((s) => s.done)?.id
  const isDone = (statusId) => !!statuses.find((s) => s.id === statusId)?.done
  const byId = new Map(docs.map((d) => [d.id, d]))

  for (const task of tasks) {
    const id = docId(task.id)
    const doc = byId.get(id)
    const labels = task.labels || []
    const labelStudent = labels.map((l) => studentByName.get(norm(l))).find(Boolean)?.id || ''
    const baseStudent = doc?.sync?.studentId || ''
    const assigneeId = !doc || labelStudent !== baseStudent ? labelStudent : doc.assigneeId || ''

    const labelWaiting = labels.includes(WAITING_LABEL)
    const baseWaiting = !!doc?.sync?.waiting
    let waiting = !doc || labelWaiting !== baseWaiting ? labelWaiting : !!doc.doneRequested
    if (!assigneeId) waiting = false

    let statusId = doc?.statusId || firstStatus
    let closing = false
    if (doc && isDone(statusId)) {
      // Done in AttendX but open in Todoist: newly approved here (close it),
      // or reopened there (or a repeating task moved on to its next date).
      if (doc.sync?.done) statusId = firstStatus
      else closing = true
    }
    if (closing) waiting = false
    // Handed to someone else (or to nobody) in Todoist: it starts over.
    if (doc && !closing && assigneeId !== (doc.assigneeId || '')) statusId = firstStatus

    const nextLabels = labels.filter((l) => l !== WAITING_LABEL && !(assigneeId !== labelStudent && studentByName.has(norm(l))))
    if (assigneeId !== labelStudent && studentById.has(assigneeId)) nextLabels.push(studentById.get(assigneeId).fullName)
    if (waiting) nextLabels.push(WAITING_LABEL)
    if (nextLabels.slice().sort().join('\n') !== labels.slice().sort().join('\n')) todoist.push({ type: 'labels', taskId: task.id, labels: nextLabels })
    if (closing) todoist.push({ type: 'close', taskId: task.id })

    const section = sections.find((s) => s.id === task.section_id)?.name || ''
    const division = divisionBySection[section] ?? (divisions.includes(section) ? section : '')
    // A finished parent is no longer in the list - keep the name it had.
    const parentTitle = task.parent_id ? tasks.find((p) => p.id === task.parent_id)?.content || doc?.parentTitle || '' : ''
    const data = {
      source: 'todoist',
      todoistId: task.id,
      title: task.content,
      parentTitle,
      description: task.description || '',
      dueDate: dueDay(task.due),
      priority: task.priority >= 3 ? 'high' : 'normal',
      division,
      project: section,
      leadName: people.find((p) => p.id === task.responsible_uid)?.name || '',
      assigneeId,
      doneRequested: waiting,
      statusId,
      sync: { studentId: assigneeId, waiting, done: closing },
    }
    const changed = !doc || Object.entries(data).some(([k, v]) => !isDeepStrictEqual(doc[k], v))
    if (changed) writes.push({ id, isNew: !doc, data })
  }

  // Tasks Todoist no longer lists as open. `gone` says what happened to them.
  for (const doc of docs) {
    const what = gone[doc.todoistId]
    if (what === 'deleted') deletes.push(doc.id)
    if (what === 'done' && doneStatus && !(isDone(doc.statusId) && doc.sync?.done)) {
      writes.push({ id: doc.id, isNew: false, data: { statusId: doneStatus, doneRequested: false, sync: { ...doc.sync, waiting: false, done: true } } })
    }
  }
  return { writes, deletes, todoist }
}
