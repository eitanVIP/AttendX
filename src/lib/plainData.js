// Firestore values that JSON cannot hold as they are (dates stored as
// Timestamps) become plain text; everything else is already plain.
export function toPlain(value) {
  if (value === null || typeof value !== 'object') return value
  if (typeof value.toDate === 'function') return value.toDate().toISOString()
  if (Array.isArray(value)) return value.map(toPlain)
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, toPlain(inner)]))
}
