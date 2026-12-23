// Just enough of the iCalendar format to read a team calendar's events as
// { title, start, end } days (end included). Repeating events are skipped.
import { dueDay } from './todoist-plan.mjs'

const addDay = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
const unescape = (s) => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1')

export function parseIcs(text) {
  const events = []
  let event = null
  for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    if (line === 'BEGIN:VEVENT') event = {}
    else if (line === 'END:VEVENT') {
      if (event?.title && event.start && !event.repeats && !event.cancelled) {
        // An all-day event's end is the day after its last one.
        let end = event.end || event.start
        if (event.endExclusive && end > event.start) end = addDay(end, -1)
        events.push({ title: event.title, start: event.start, end })
      }
      event = null
    } else if (event) {
      const at = line.indexOf(':')
      const [name, ...params] = line.slice(0, at).split(';')
      const value = line.slice(at + 1)
      if (name === 'SUMMARY') event.title = unescape(value).trim()
      if (name === 'RRULE' || name === 'RECURRENCE-ID') event.repeats = true
      if (name === 'STATUS' && value === 'CANCELLED') event.cancelled = true
      if (name === 'DTSTART' || name === 'DTEND') {
        const allDay = params.includes('VALUE=DATE')
        const iso = `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`
        const time = `T${value.slice(9, 11)}:${value.slice(11, 13)}:00`
        const day = allDay ? iso : dueDay({ date: iso + time + (value.endsWith('Z') ? 'Z' : '') })
        if (name === 'DTSTART') event.start = day
        else {
          // Ending exactly at midnight belongs to the day before.
          const midnight = !allDay && (value.endsWith('Z') ? new Date(iso + time + 'Z').toLocaleTimeString('en-GB', { timeZone: 'Asia/Jerusalem' }) === '00:00:00' : value.slice(9, 13) === '0000')
          event.end = day
          event.endExclusive = allDay || midnight
        }
      }
    }
  }
  return events.sort((a, b) => a.start.localeCompare(b.start))
}
