import { statusOf } from './tasks'
import { t } from './i18n'

// Which tasks were done at a meeting. The session keeps `tasksDone` as a list
// of { id, title }: the title is copied in so the record still reads right if
// the task is later renamed or deleted from the Tasks tab.

export function taskSnapshot(task) {
  // The English title travels with it so the meeting can show that in English mode.
  return { id: task.id, title: task.title || '', ...(task.titleEn ? { titleEn: task.titleEn } : {}) }
}

// The tasks to offer when adding to a session: not already chosen, matching
// the search, and still-open ones first (they are what a meeting usually
// works on). With nothing typed it is simply the first few.
export function taskChoices(tasks, statuses, chosenIds, search, limit = 8) {
  const q = search.trim().toLowerCase()
  const chosen = new Set(chosenIds)
  const isDone = (task) => (statusOf(task, statuses).done ? 1 : 0)
  return tasks
    .filter((task) => !chosen.has(task.id) && (!q || (task.title || '').toLowerCase().includes(q)))
    .sort((a, b) => isDone(a) - isDone(b) || (a.title || '').localeCompare(b.title || ''))
    .slice(0, limit)
}

export function tasksDoneLabel(count) {
  return count === 1 ? t('1 task done') : t('{n} tasks done', { n: count })
}

// A task the admin typed that does not exist yet. It is only a placeholder
// ({ isNew: true }) until the meeting is saved - then createPendingTasks makes
// the real task - so cancelling the form leaves nothing behind.
export function pendingTask(title) {
  return { id: `new:${Math.random().toString(36).slice(2, 10)}`, title: title.trim(), isNew: true }
}

// The title to offer "Create task" for: what was typed, unless a task (or a
// chosen entry) already has that name, in which case pick that one instead.
export function newTaskTitle(search, tasks, chosen) {
  const title = search.trim()
  if (!title) return ''
  const same = (item) => (item.title || '').trim().toLowerCase() === title.toLowerCase()
  return tasks.some(same) || chosen.some(same) ? '' : title
}
