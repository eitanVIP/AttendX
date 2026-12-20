import { statusOf } from './taskData'

// "New task for you": which of a student's own tasks they have not seen yet.
// Remembered per device (localStorage), per team and student, as the list of
// task ids already seen. A device's very first look records everything as
// seen, so nobody is greeted by every task they already had.

const SEEN_EVENT = 'attendx:tasks-seen'
const key = (teamId, studentId) => `attendx.seenTasks.${teamId}.${studentId}`

// The ids seen so far, or null when this device has never looked.
export function readSeen(storage, teamId, studentId) {
  try {
    const raw = storage?.getItem(key(teamId, studentId))
    if (raw == null) return null
    const list = JSON.parse(raw)
    return Array.isArray(list) ? list : null
  } catch {
    return null
  }
}

export function writeSeen(storage, teamId, studentId, ids) {
  try {
    storage?.setItem(key(teamId, studentId), JSON.stringify([...new Set(ids)]))
  } catch {
    // private mode or full storage: the notice just shows again next time
  }
}

// The student's unfinished tasks they have not seen. Nothing when this
// device has never looked (`seen` is null).
export function unseenTasks(tasks, statuses, studentId, seen) {
  if (!seen) return []
  const known = new Set(seen)
  return tasks.filter((t) => t.assigneeId === studentId && !known.has(t.id) && !statusOf(t, statuses).done)
}

// Marks tasks as seen and tells the notice (NewTaskNotice.jsx) to look again -
// for example right before a student takes a task, so they aren't told about
// a task they just took themself.
export function markTasksSeen(teamId, studentId, ids, storage = globalThis.localStorage) {
  writeSeen(storage, teamId, studentId, [...(readSeen(storage, teamId, studentId) || []), ...ids])
  globalThis.dispatchEvent?.(new Event(SEEN_EVENT))
}

export function onTasksSeen(listener) {
  globalThis.addEventListener?.(SEEN_EVENT, listener)
  return () => globalThis.removeEventListener?.(SEEN_EVENT, listener)
}
