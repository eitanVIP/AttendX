import { countedRecords, skippedWeekStarts, studentPlanAttendance, summarizeAttendance } from './attendance'

export function normalizeStudent(raw) {
  if (Array.isArray(raw.divisions)) {
    return { ...raw, subdivisions: raw.subdivisions || {} }
  }
  const { division, subdivision, ...rest } = raw
  return {
    ...rest,
    divisions: division ? [division] : [],
    subdivisions: division && subdivision ? { [division]: [subdivision] } : {},
  }
}

function sameList(a, b) {
  return a.length === b.length && a.every((x, i) => x === b[i])
}

// Reconciles a student's memberships against the team's division structure:
// renamed divisions/subdivisions follow the rename (`renames` maps old name
// to new, subdivision renames keyed by the division's *old* name), and
// anything the team no longer has is dropped. Returns the corrected fields,
// or null when the student already matches.
export function remapStudentDivisions(student, structure, renames = { divisions: {}, subdivisions: {} }) {
  const teamDivisions = structure.divisions || []
  const teamSubs = structure.subdivisionsByDivision || {}
  const divisions = []
  const subdivisions = {}
  for (const d of student.divisions) {
    const nd = renames.divisions[d] ?? d
    if (!teamDivisions.includes(nd) || divisions.includes(nd)) continue
    divisions.push(nd)
    const validSubs = teamSubs[nd] || []
    const subs = []
    for (const s of student.subdivisions[d] || []) {
      const ns = renames.subdivisions[d]?.[s] ?? s
      if (validSubs.includes(ns) && !subs.includes(ns)) subs.push(ns)
    }
    if (subs.length) subdivisions[nd] = subs
  }
  const unchanged =
    sameList(divisions, student.divisions) &&
    Object.keys(student.subdivisions).length === Object.keys(subdivisions).length &&
    Object.entries(subdivisions).every(([d, subs]) => sameList(subs, student.subdivisions[d] || []))
  return unchanged ? null : { divisions, subdivisions }
}

// The same active/autoInactive normalization useStudents (firestore-hooks)
// applies to every student in one collection-wide pass, but for just one -
// used by the student-facing My Profile page, which only ever needs its
// own status and already has its own attendance records fetched for the
// history table, so there's no need to pull every student's attendance the
// way the admin hook does. `structure` is { divisions,
// subdivisionsByDivision, minAttendancePercent }.
export function normalizeStudentForView(raw, structure, attendanceRecords, sessionById = {}) {
  const base = normalizeStudent(raw)
  const student = { ...base, ...(remapStudentDivisions(base, structure) || {}) }
  const minPercent = structure.minAttendancePercent || 0
  const skippedStarts = skippedWeekStarts(structure.skippedWeeks, structure.weekStartsOn)
  const planInfo = structure.attendancePlans?.length
    ? studentPlanAttendance(student, attendanceRecords, sessionById, {
        plans: structure.attendancePlans,
        weekStartsOn: structure.weekStartsOn,
        flagWeeks: structure.attendanceFlagWeeks,
        skippedStarts,
      })
    : null
  const counted = countedRecords(attendanceRecords, sessionById, skippedStarts, structure.weekStartsOn)
  const percent = minPercent > 0 ? (planInfo ? planInfo.percent : summarizeAttendance(counted).percent) : null
  const autoInactive = percent !== null && percent < minPercent
  return {
    ...student,
    attendancePercent: percent,
    planInfo,
    skippedWeekStarts: skippedStarts,
    weekStartsOn: structure.weekStartsOn ?? 0,
    autoInactive,
    active: student.status !== 'inactive' && !autoInactive,
  }
}

// "Mechanical (Design, CAD) · Controls" - the one-line summary of where a
// student sits, used wherever there's room for a single cell of text.
export function describeStudentDivisions(student) {
  return student.divisions
    .map((d) => {
      const subs = student.subdivisions[d] || []
      return subs.length ? `${d} (${subs.join(', ')})` : d
    })
    .join(' · ')
}

export function studentCommunityHours(logs, studentId) {
  return logs
    .filter((l) => l.studentId === studentId)
    .reduce((sum, l) => sum + (Number(l.hours) || 0), 0)
}
