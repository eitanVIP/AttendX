// How a meeting is named on screen: "Who it is for: what it was about", so the
// attendance list reads in order without opening each meeting - "General: ..."
// for everyone, "Mechanics: ..." (or Electrical, ...) for one division.
// The second part is either the description that was typed or, when the
// meeting is set to it, the main tasks recorded as done. The stored `name` is
// only that second part; the prefix is worked out here from `targetDivision`,
// so changing who a meeting is for changes its title everywhere.
//
// The division name is shown in the chosen language too (see dataLabels.js).
// The words added here ("General", "Meeting", "+2 more") are English unless a
// translator is passed: screens pass `t` so they read in the chosen language,
// while the change log (which stays English) passes nothing.

import { dataLabel, localName, taskTitle } from './dataLabels'

const plain = (text, vars) => (vars ? text.replace(/\{(\w+)\}/g, (whole, name) => (name in vars ? String(vars[name]) : whole)) : text)

export function sessionAudience(session, tr = plain) {
  if (!session?.targetDivision || session.targetDivision === 'all') return tr('General')
  // The change log passes no translator and keeps the name as stored.
  return tr === plain ? session.targetDivision : dataLabel(session.targetDivision)
}

// "Fix the intake, Wire the panel +2 more" - the first few titles, then a count.
export function mainTasksSummary(tasksDone, max = 2, tr = plain) {
  const titles = (tasksDone || []).map((task) => ((tr === plain ? task.title : taskTitle(task)) || '').trim()).filter(Boolean)
  if (titles.length === 0) return ''
  const shown = titles.slice(0, max).join(', ')
  return titles.length > max ? tr('{shown} +{n} more', { shown, n: titles.length - max }) : shown
}

// The part after the colon.
export function sessionBody(session, tr = plain) {
  const typed = ((tr === plain ? session?.name : localName(session)) || '').trim()
  const fromTasks = mainTasksSummary(session?.tasksDone, 2, tr)
  if (session?.nameFromTasks && fromTasks) return fromTasks
  return typed || fromTasks || tr('Meeting')
}

export function sessionTitle(session, tr = plain) {
  const audience = sessionAudience(session, tr)
  const body = sessionBody(session, tr)
  // A name that already starts with the audience ("Mechanics: weekly", or the
  // division as typed in Hebrew) is not prefixed a second time.
  const typedAudience = session?.targetDivision && session.targetDivision !== 'all' ? session.targetDivision : audience
  const lower = body.toLowerCase()
  if (lower.startsWith(`${audience.toLowerCase()}:`) || lower.startsWith(`${typedAudience.toLowerCase()}:`)) return body
  return `${audience}: ${body}`
}
