// Sorting the Students list by a column (click a header; click again to flip it
// or clear it). With no column chosen the list keeps the order it is stored in.
//
// Grades are ranked by school year (9th = ט ... 12th = יב), not as text.
const GRADE_RANK = { ט: 9, י: 10, יא: 11, יב: 12 }

function gradeRank(grade) {
  const key = String(grade || '').replace(/["'״׳]/g, '').trim()
  return GRADE_RANK[key] ?? null
}

// Active first, then inactive on purpose, then inactive because of attendance.
function statusRank(student) {
  if (student.active) return 0
  return student.status === 'inactive' ? 1 : 2
}

const text = (value) => String(value || '')

// What each sortable column compares. `null` means "has no value", which always
// goes to the bottom whichever way the column is sorted.
const VALUES = {
  name: (s) => text(s.fullName) || null,
  division: (s) => (s.divisions || []).join(', ') || null,
  grade: (s) => gradeRank(s.grade),
  plan: (s) => text(s.planInfo?.plan) || null,
  status: (s) => statusRank(s),
}

export const SORT_KEYS = Object.keys(VALUES)

function compare(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return text(a).localeCompare(text(b), undefined, { numeric: true })
}

export function sortStudents(students, key, dir = 'asc') {
  const valueOf = VALUES[key]
  if (!valueOf) return students
  const sign = dir === 'desc' ? -1 : 1
  return [...students].sort((a, b) => {
    const x = valueOf(a)
    const y = valueOf(b)
    if (x === null && y === null) return compare(a.fullName, b.fullName)
    if (x === null) return 1
    if (y === null) return -1
    return sign * compare(x, y) || compare(a.fullName, b.fullName)
  })
}

// Clicking a header: a new column starts ascending, the same column flips to
// descending, and a third click goes back to the stored order.
export function nextSort(current, key) {
  if (current.key !== key) return { key, dir: 'asc' }
  if (current.dir === 'asc') return { key, dir: 'desc' }
  return { key: null, dir: 'asc' }
}
