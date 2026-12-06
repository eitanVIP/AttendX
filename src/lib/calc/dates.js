// Local calendar date as YYYY-MM-DD, matching how session/target dates are
// stored (toISOString would roll over at UTC midnight, hours before it
// does in Israel).
export function todayISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Every timestamp this app stores (log entries, streak contributions) is a
// plain UTC ISO string (see logEntry in actions.js) - this is the one place
// that renders one in the team's own local time (Israel) rather than every
// call site slicing the raw UTC string as if it were already local, which
// is off by 2-3 hours depending on daylight saving.
export function formatLocalDateTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d)
  const get = (type) => parts.find((p) => p.type === type)?.value || ''
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}`
}

// Renders a stored YYYY-MM-DD date (session/target/purchase dates, all
// plain local calendar dates with no time component - see todayISO above)
// for display as DD/MM/YYYY. Storage, sorting/comparison ('<' on the ISO
// string) and <input type="date"> values all stay ISO, which is the only
// format that does both correctly - this is only for text a person reads.
export function formatDate(iso) {
  if (!iso) return '—'
  const [y, m, d] = iso.split('-')
  if (!y || !m || !d) return iso
  return `${d}/${m}/${y}`
}

// Time left until an event's date (local midnight at its start). Past
// events report `past`; the event's own day is `today` rather than a
// negative countdown.
export function eventCountdown(dateISO, now = new Date()) {
  const [y, m, d] = dateISO.split('-').map(Number)
  const start = new Date(y, m - 1, d)
  const end = new Date(y, m - 1, d + 1)
  const ms = start - now
  const today = now >= start && now < end
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  return {
    past: now >= end,
    today,
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  }
}

export function parseISODate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

function toISODate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

// The first day of the week `iso` falls in; weekStartsOn is 0 (Sunday) to 6.
export function weekStartISO(iso, weekStartsOn = 0) {
  const date = parseISODate(iso)
  date.setDate(date.getDate() - ((date.getDay() - weekStartsOn + 7) % 7))
  return toISODate(date)
}

// The moment `days` days ago, as an ISO string (the "older than" cutoff the
// purges of the log, Recently deleted and reported problems use).
export function isoDaysAgo(days, now = Date.now()) {
  return new Date(now - days * 86400000).toISOString()
}
