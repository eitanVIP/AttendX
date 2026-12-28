import { isDeepStrictEqual } from 'node:util'

// Decides what has to change so Todoist and AttendX agree. Pure (no network),
// so the rules can be tested - scripts/todoist-sync.mjs does the reading and
// writing.
//
// Todoist is where the leads work, so it owns a task's section and responsible
// lead. The rest travels both ways: title, description, date, priority, which
// student does it (a label with the student's name), "waiting for approval" (a
// label) and done. For those, `sync` on the AttendX task remembers what both
// sides agreed on last time: whichever side differs from it is the one that
// changed. When both changed, Todoist wins.
//
// An open task made in AttendX is added to Todoist too, and keeps its AttendX
// id (`origin: 'attendx'`). Repeating ones stay in AttendX, which makes their
// next copy when they are finished here.
export const WAITING_LABEL = 'ממתין לאישור'
export const docId = (todoistId) => `td-${todoistId}`

const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase()

export function dueDay(due, timeZone = 'Asia/Jerusalem') {
  const value = due?.date || ''
  // A date-time ending in Z is UTC; anything else is already the local day.
  if (!value.endsWith('Z')) return value.slice(0, 10)
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(value))
}

const sameText = (a, b) => String(a || '').trim() === String(b || '').trim()

// The title, description, date and priority both sides should end up with, and
// what Todoist has to be told for that.
function sharedFields(task, doc) {
  const base = doc?.sync?.fields
  // Todoist's lowest priority is "normal", so a low one is only known here.
  const quiet = (base || doc)?.priority === 'low' ? 'low' : 'normal'
  const theirs = {
    title: task.content,
    description: task.description || '',
    dueDate: dueDay(task.due),
    priority: task.priority >= 3 ? 'high' : quiet,
  }
  const fields = { ...theirs }
  const send = {}
  if (!doc) return { fields, send }
  const keepOurs = (key) => {
    if (sameText(doc[key], theirs[key])) return false
    if (base) return theirs[key] === base[key]
    // Linked for the first time: only fill in what Todoist doesn't have.
    return doc.source !== 'todoist' && !theirs[key]
  }
  if (keepOurs('title') && doc.title?.trim()) send.content = fields.title = doc.title.trim()
  if (keepOurs('description')) send.description = fields.description = doc.description || ''
  // A new date would end a repeating task's repeating.
  if (keepOurs('dueDate') && !task.due?.is_recurring) {
    fields.dueDate = doc.dueDate || ''
    send.due_date = fields.dueDate || null
  }
  if (keepOurs('priority')) {
    fields.priority = doc.priority || 'normal'
    if ((fields.priority === 'high') !== (theirs.priority === 'high')) send.priority = fields.priority === 'high' ? 4 : 1
  }
  return { fields, send }
}

// The start date after Todoist moved the due date: a one-day task moves as a
// whole, and a longer one can't start after it ends.
function movedStart(doc, dueDate) {
  const start = doc?.startDate || ''
  if (!start || dueDate === (doc.dueDate || '')) return start
  if (start === doc.dueDate || (dueDate && start > dueDate)) return dueDate
  return start
}

// `docs` are the AttendX tasks already linked to Todoist, `own` the others.
export function planSync({ own = [], tasks, sections, people, docs, students, statuses, divisionBySection = {}, divisions = [], gone = {} }) {
  const writes = []
  const deletes = []
  const todoist = []
  const creates = []
  const studentByName = new Map(students.map((s) => [norm(s.fullName), s]))
  const studentById = new Map(students.map((s) => [s.id, s]))
  const firstStatus = statuses[0].id
  const doneStatus = statuses.find((s) => s.done)?.id
  const isDone = (statusId) => !!statuses.find((s) => s.id === statusId)?.done
  const byTodoistId = new Map(docs.map((d) => [d.todoistId, d]))

  for (const doc of own) {
    if (isDone(doc.statusId) || doc.repeat || !doc.title?.trim()) continue
    // The same task is already there: added by hand, or by a round that broke
    // off before it could save the link. Link the two instead of adding another.
    const twin = tasks.find((t) => !byTodoistId.has(t.id) && norm(t.content) === norm(doc.title))
    if (twin) {
      byTodoistId.set(twin.id, doc)
      continue
    }
    const student = studentById.get(doc.assigneeId)
    const waiting = !!(student && doc.doneRequested)
    const section = [doc.project, doc.division].map((name) => name && sections.find((s) => norm(s.name) === norm(name))).find(Boolean)
    const fields = { title: doc.title.trim(), description: doc.description || '', dueDate: doc.dueDate || '', priority: doc.priority || 'normal' }
    creates.push({
      id: doc.id,
      task: {
        content: fields.title,
        description: fields.description,
        priority: fields.priority === 'high' ? 4 : 1,
        labels: [...(student ? [student.fullName] : []), ...(waiting ? [WAITING_LABEL] : [])],
        ...(fields.dueDate && { due_date: fields.dueDate }),
        ...(section && { section_id: section.id }),
      },
      data: { source: 'todoist', origin: 'attendx', sync: { studentId: student ? doc.assigneeId : '', waiting, done: false, fields } },
    })
  }

  for (const task of tasks) {
    const doc = byTodoistId.get(task.id)
    const id = doc?.id || docId(task.id)
    const fromAttendx = !!doc && (doc.origin === 'attendx' || doc.source !== 'todoist')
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
    const { fields, send } = sharedFields(task, doc)
    if (Object.keys(send).length) todoist.push({ type: 'fields', taskId: task.id, fields: send })
    if (closing) todoist.push({ type: 'close', taskId: task.id })

    const section = sections.find((s) => s.id === task.section_id)?.name || ''
    const division = divisionBySection[section] ?? (divisions.includes(section) ? section : (fromAttendx && doc.division) || '')
    const startDate = movedStart(doc, fields.dueDate)
    // A finished parent is no longer in the list - keep the name it had.
    const parentTitle = task.parent_id ? tasks.find((p) => p.id === task.parent_id)?.content || doc?.parentTitle || '' : ''
    const data = {
      source: 'todoist',
      todoistId: task.id,
      ...(fromAttendx && { origin: 'attendx' }),
      ...fields,
      ...(startDate !== (doc?.startDate || '') && { startDate }),
      parentTodoistId: task.parent_id || '',
      parentTitle,
      division,
      project: section || (fromAttendx && doc.project) || '',
      leadName: people.find((p) => p.id === task.responsible_uid)?.name || '',
      assigneeId,
      doneRequested: waiting,
      statusId,
      sync: { studentId: assigneeId, waiting, done: closing, fields },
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
  return { writes, deletes, todoist, creates }
}
