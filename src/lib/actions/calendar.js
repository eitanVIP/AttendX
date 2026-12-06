import { deleteField, updateDoc } from 'firebase/firestore'
import { deleteCalendarEvent, ensureGoogleCalendarToken, upsertCalendarEvent } from '../googleCalendar'

// Keeps a Firestore doc's linked Google Calendar event (see
// upsertCalendarEvent/deleteCalendarEvent in googleCalendar.js) in step
// with whatever its own due date just became - creates one the first time
// a date is set, updates it in place while the date keeps changing, and
// removes it if the date is cleared. A no-op whenever nobody's connected
// Google Calendar in this session (see ensureGoogleCalendarToken) - and
// never throws even when it does run, since a slow or failed Calendar API
// call must never block or break the real Firestore save every caller
// below already made before this runs. `ref` is the doc to write
// googleCalendarEventId back onto once an event is created or replaced.
// Resolves true unless the Calendar call actually failed (so the bulk sync
// can count failures).
export async function syncDocCalendarEvent(ref, { title, date, endDate, description, previousEventId }) {
  if (!(await ensureGoogleCalendarToken())) return true
  try {
    if (date) {
      const id = await upsertCalendarEvent({ eventId: previousEventId, title, date, endDate, description })
      if (id && id !== previousEventId) await updateDoc(ref, { googleCalendarEventId: id })
    } else if (previousEventId) {
      await deleteCalendarEvent(previousEventId)
      await updateDoc(ref, { googleCalendarEventId: deleteField() })
    }
    return true
  } catch (e) {
    console.error('Google Calendar sync failed', e)
    return false
  }
}
