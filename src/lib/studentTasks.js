import { isTaken } from './mentors'

// What a student who isn't a task lead sees: their own tasks, and the ones
// nobody has taken yet in their own divisions. This only hides the rest on
// screen - student access is one shared team code (see firestore.rules).
export function isOpenFor(task, divisions, statuses) {
  const done = !!statuses.find((s) => s.id === task.statusId)?.done
  return !isTaken(task) && !done && !!task.division && divisions.includes(task.division)
}

// The status a task moves to when a student starts on it: the first one after
// "to do" that is neither finished nor blocked. '' if the task has already
// left the first status, or the team has no such status.
export function startStatusId(task, statuses) {
  const current = statuses.find((s) => s.id === task.statusId) || statuses[0]
  if (current.id !== statuses[0].id) return ''
  return statuses.slice(1).find((s) => !s.done && !s.blocked)?.id || ''
}

export function studentTasks(tasks, studentId, divisions, statuses) {
  return tasks.filter((t) => t.assigneeId === studentId || isOpenFor(t, divisions, statuses))
}
