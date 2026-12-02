import { addDoc, collection, getDoc } from 'firebase/firestore'
import { auth, db } from '../firebase'

// "Recently deleted": before a student, meeting or task is deleted, a copy of
// it is kept in teams/{teamId}/trash so a mis-tap can be undone from
// Settings. Copies are kept for a month and then cleared.
export const TRASH_DAYS = 30

// What kind of thing was deleted -> the collection it lives in.
export const TRASH_COLLECTIONS = { student: 'students', session: 'sessions', task: 'tasks' }

// Fields that point at things outside the copy and would be wrong after a
// restore: a deleted task's Google Calendar entry is gone too, so the restored
// task gets a fresh one the next time dates are synced.
const DROPPED_ON_RESTORE = { task: ['googleCalendarEventId', 'calendarSynced'] }

export function restoredData(kind, data) {
  const dropped = DROPPED_ON_RESTORE[kind] || []
  return Object.fromEntries(Object.entries(data || {}).filter(([key]) => !dropped.includes(key)))
}

// Saves a copy of the document at `ref` (it must still exist) and returns it
// (what restoreFromTrash takes). Called before the delete, so a failure here
// stops the delete instead of losing the data.
export async function saveToTrash(teamId, kind, ref, label) {
  const snap = await getDoc(ref)
  if (!snap.exists()) return null
  const entry = {
    kind,
    label,
    originalId: ref.id,
    data: snap.data(),
    deletedAt: new Date().toISOString(),
    deletedBy: auth.currentUser?.email || '',
  }
  const saved = await addDoc(collection(db, 'teams', teamId, 'trash'), entry)
  return { id: saved.id, ...entry }
}
