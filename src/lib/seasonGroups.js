import { daysBetween } from './taskData'

// Sorts the team calendar's events into the season's stages by words in their
// names (the calendar has no field for it). The first match wins, so the
// order matters: "דד ליין" before the robots, "רובוט תחרות" before "תחרות".
const COMPETITION = /אזורית|אזורת|ארצית|^תחרות|regional|championship/i
const DEADLINE = /דד\s?ליין|deadline/i
const RULES = [
  ['events', DEADLINE],
  ['robotA', /רובוט א(?![א-ת])/],
  ['robotB', /רובוט ב(?![א-ת])/],
  ['robotComp', /רובוט תחרות/],
  ['events', COMPETITION],
  ['events', /יום הקמות/],
  ['improve', /שיפור|שדרוג/],
  ['field', /מגרש/],
]

// In the order they are shown. The names are English keys for t().
export const SEASON_GROUPS = [
  { id: 'events', name: 'Competitions and deadlines', color: '#dc2626' },
  { id: 'field', name: 'Playing field', color: '#16a34a' },
  { id: 'robotA', name: 'Robot A', color: '#2563eb' },
  { id: 'robotB', name: 'Robot B', color: '#8b5cf6' },
  { id: 'robotComp', name: 'Competition robot', color: '#ea580c' },
  { id: 'improve', name: 'Improvements', color: '#0891b2' },
  { id: 'other', name: 'General', color: '#6b7280' },
]

export const isCompetition = (event) => COMPETITION.test(event.title)
export const isDeadline = (event) => DEADLINE.test(event.title)
export const groupIdOf = (event) => RULES.find(([, pattern]) => pattern.test(event.title))?.[0] || 'other'

export function groupSeason(events) {
  return SEASON_GROUPS.map((group) => ({ ...group, events: events.filter((e) => groupIdOf(e) === group.id) })).filter((group) => group.events.length > 0)
}

// What the line above the Gantt says: the stages running today, or the next
// event when none is, and the next competition with the days left to it.
export function seasonNow(events, today) {
  const stages = groupSeason(events)
    .filter((g) => !['events', 'other'].includes(g.id))
    .filter((g) => g.events.some((e) => e.start <= today && e.end >= today))
    .map((g) => g.name)
  const upcoming = events.filter((e) => e.start > today).sort((a, b) => a.start.localeCompare(b.start))
  const withDays = (event) => event && { title: event.title, days: Math.max(0, daysBetween(today, event.start)) }
  const competition = events.filter((e) => isCompetition(e) && e.end >= today).sort((a, b) => a.start.localeCompare(b.start))[0]
  return { stages, next: withDays(upcoming[0]) || null, competition: withDays(competition) || null }
}
