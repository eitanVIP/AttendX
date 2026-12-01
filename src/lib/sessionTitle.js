// How a meeting is named on screen: "Who it is for: what it was about", so the
// attendance list reads in order without opening each meeting - "General: ..."
// for everyone, "Mechanics: ..." (or Electrical, ...) for one division.
// The second part is either the description that was typed or, when the
// meeting is set to it, the main tasks recorded as done. The stored `name` is
// only that second part; the prefix is worked out here from `targetDivision`,
// so changing who a meeting is for changes its title everywhere.

export function sessionAudience(session, general = 'General') {
  return session?.targetDivision && session.targetDivision !== 'all' ? session.targetDivision : general
}

// "Fix the intake, Wire the panel +2 more" - the first few titles, then a count.
export function mainTasksSummary(tasksDone, max = 2) {
  const titles = (tasksDone || []).map((task) => (task.title || '').trim()).filter(Boolean)
  if (titles.length === 0) return ''
  const shown = titles.slice(0, max).join(', ')
  return titles.length > max ? `${shown} +${titles.length - max} more` : shown
}

// The part after the colon.
export function sessionBody(session) {
  const typed = (session?.name || '').trim()
  const fromTasks = mainTasksSummary(session?.tasksDone)
  if (session?.nameFromTasks && fromTasks) return fromTasks
  return typed || fromTasks || 'Meeting'
}

export function sessionTitle(session, general = 'General') {
  const audience = sessionAudience(session, general)
  const body = sessionBody(session)
  // A name that already starts with the audience ("Mechanics: weekly") is not
  // prefixed a second time.
  if (body.toLowerCase().startsWith(`${audience.toLowerCase()}:`)) return body
  return `${audience}: ${body}`
}
