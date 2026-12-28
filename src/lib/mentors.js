import { t } from './i18n'

// Mentors are only names (teams/{teamId}/settings/mentors, { mentors: [{ id,
// name, removed? }] }) - no login, attendance or streaks. A task given to one
// has `mentorId` and an empty `assigneeId`, so everything that counts students
// leaves it out. If both are set (the Todoist sync can hand such a task to a
// student), the student has it.
export const isMentorTask = (task) => !task.assigneeId && !!task.mentorId

// Whether someone - a student or a mentor - is on the task.
export const isTaken = (task) => !!(task.assigneeId || task.mentorId)

// Who has a task, as one value for the pickers: a student's id, 'm:' and a
// mentor's id, or '' for nobody.
export const mentorValue = (id) => `m:${id}`
export const ownerValue = (task) => task.assigneeId || (task.mentorId ? mentorValue(task.mentorId) : '')

// The task fields that a picked value stands for.
export function ownerFields(value) {
  return value.startsWith('m:') ? { assigneeId: '', mentorId: value.slice(2) } : { assigneeId: value, mentorId: '' }
}

export const mentorName = (id, mentors) => mentors.find((m) => m.id === id)?.name || t('(removed mentor)')

// The name of whoever has the task, '' for nobody.
export function ownerName(task, students, mentors) {
  if (task.assigneeId) return students.find((s) => s.id === task.assigneeId)?.fullName || t('(removed student)')
  return task.mentorId ? mentorName(task.mentorId, mentors) : ''
}

export const activeMentors = (mentors) => mentors.filter((m) => !m.removed)

// The list to save after an edit in Settings. A mentor taken off it stays,
// marked as removed, so the tasks they had still show their name; adding the
// same name again brings that mentor back.
export function mergeMentors(previous, rows) {
  const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()
  const kept = rows
    .map((r) => ({ id: r.id, name: r.name.trim() }))
    .filter((r) => r.name)
    .map((r) => {
      if (previous.some((p) => p.id === r.id)) return r
      const back = previous.find((p) => p.removed && same(p.name, r.name))
      return back ? { ...r, id: back.id } : r
    })
  const removed = previous.filter((p) => !kept.some((r) => r.id === p.id)).map((p) => ({ ...p, removed: true }))
  return [...kept, ...removed]
}
