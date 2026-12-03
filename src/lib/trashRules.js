// "Recently deleted": before a student, meeting or task is deleted, a copy of
// it is kept in teams/{teamId}/trash so a mis-tap can be undone from
// Settings. Copies are kept for a month and then cleared.
export const TRASH_DAYS = 30

// What kind of thing was deleted -> the collection it lives in.
export const TRASH_COLLECTIONS = { student: 'students', session: 'sessions', task: 'tasks', match: 'matches' }

// Fields that point at things outside the copy and would be wrong after a
// restore: a deleted task's Google Calendar entry is gone too, so the restored
// task gets a fresh one the next time dates are synced.
const DROPPED_ON_RESTORE = { task: ['googleCalendarEventId', 'calendarSynced'] }

export function restoredData(kind, data) {
  const dropped = DROPPED_ON_RESTORE[kind] || []
  return Object.fromEntries(Object.entries(data || {}).filter(([key]) => !dropped.includes(key)))
}
