import { addDoc, collection, deleteDoc, doc, updateDoc } from 'firebase/firestore'
import { db } from '../../firebase'
import { deleteCalendarEvent } from '../googleCalendar'
import { syncDocCalendarEvent } from './calendar'
import { logChange } from './core'

export async function addEvent(teamId, event) {
  const ref = await addDoc(collection(db, 'teams', teamId, 'events'), event)
  await Promise.all([
    logChange(teamId, 'event', 'create', `Added event "${event.name}" (${event.date})`),
    syncDocCalendarEvent(ref, { title: event.name, date: event.date }),
  ])
  return ref
}

// `previous` (the event as it was before this edit) is what lets a date
// change follow its already-linked Google Calendar event instead of
// creating a second one - Settings.jsx passes the row it's editing, same
// as deleteEvent below already takes the whole event rather than an id.
export function updateEvent(teamId, eventId, changes, previous) {
  const ref = doc(db, 'teams', teamId, 'events', eventId)
  return Promise.all([
    updateDoc(ref, changes),
    logChange(teamId, 'event', 'update', `Updated event "${changes.name || eventId}"`),
    syncDocCalendarEvent(ref, {
      title: changes.name ?? previous?.name,
      date: 'date' in changes ? changes.date : previous?.date,
      previousEventId: previous?.googleCalendarEventId,
    }),
  ])
}

// Takes the whole event (not just its id) - Settings.jsx already has it at
// the call site, so the log can name it without an extra read, and its
// linked Google Calendar event (if any) can be cleaned up right alongside.
export function deleteEvent(teamId, event) {
  return Promise.all([
    deleteDoc(doc(db, 'teams', teamId, 'events', event.id)),
    logChange(teamId, 'event', 'delete', `Deleted event "${event.name}"`),
    deleteCalendarEvent(event.googleCalendarEventId),
  ])
}
