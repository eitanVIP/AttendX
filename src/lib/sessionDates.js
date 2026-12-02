// The other meetings held on the same day as `date`. Used to ask "are you sure?"
// before saving a second meeting on a day that already has one - a typo in the
// date is the usual reason. `exceptId` leaves out the meeting being edited.
export function sessionsOnDate(sessions, date, exceptId = null) {
  if (!date) return []
  return (sessions || []).filter((s) => s.date === date && s.id !== exceptId)
}
