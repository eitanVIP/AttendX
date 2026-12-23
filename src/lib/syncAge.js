const HOUR = 60

// How long ago the Todoist sync ran, in the largest whole unit; null if unknown.
export function syncAge(at, now) {
  const time = Date.parse(at)
  if (Number.isNaN(time)) return null
  const minutes = Math.max(0, Math.floor((now - time) / 60_000))
  const stale = minutes > HOUR
  if (minutes < HOUR) return { value: minutes, unit: 'minute', stale }
  if (minutes < 24 * HOUR) return { value: Math.floor(minutes / HOUR), unit: 'hour', stale }
  return { value: Math.floor(minutes / (24 * HOUR)), unit: 'day', stale }
}
