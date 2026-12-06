import { DEFAULT_STREAK_RESET_DAYS } from './constants'

// Three streak "kinds" share this exact shape on the student doc, each
// under its own field prefix - trainingStreak/trainingStreakFrozen/
// trainingStreakUpdatedAt for 'training', communityStreak/... for
// 'community'. Attendance is deliberately NOT one of these (see
// attendanceStreak below) - it isn't a stored counter at all.
export const STREAK_KINDS = [
  { id: 'training', label: 'Training' },
  { id: 'community', label: 'Community' },
  { id: 'attendance', label: 'Attendance' },
]

// The leaderboards (Dashboard, Streaks page) also rank a tasks streak. Like
// attendance it isn't stored on the student - see taskStreaksByStudent in
// tasks.js - so a profile's own streak card keeps to STREAK_KINDS.
export const LEADERBOARD_STREAK_KINDS = [...STREAK_KINDS, { id: 'tasks', label: 'Tasks' }]

// Which field on the student doc holds a kind's contribution list. Kept
// irregular for 'training' (`streakContributions`, no prefix) rather than
// renamed to `trainingStreakContributions` - that field predates community/
// attendance streaks existing at all, and renaming it would orphan every
// student's existing history.
export function streakContributionsField(kind) {
  return kind === 'training' ? 'streakContributions' : `${kind}StreakContributions`
}

// Training/community streak: incremented once per completed training or
// logged community-hours entry (see setTrainingCompletion/CommunityHours'
// own submit handler) and shown as 0 once `resetDays` have passed since the
// last one (an admin-configurable team setting - see Settings.jsx) -
// computed here at render time from the stored count + timestamp rather
// than reset by a scheduled job, since the free Firestore plan has no Cloud
// Functions to run one. An admin-frozen streak (`{kind}StreakFrozen`)
// ignores the gap entirely, and an admin can also just overwrite the stored
// count directly (see updateStudentStreak).
export function effectiveStreak(student, resetDays = DEFAULT_STREAK_RESET_DAYS, kind = 'training') {
  const streak = student[`${kind}Streak`] || 0
  if (streak <= 0) return 0
  if (student[`${kind}StreakFrozen`]) return streak
  const last = student[`${kind}StreakUpdatedAt`]
  if (!last) return streak
  const days = (Date.now() - new Date(last).getTime()) / 86400000
  return days <= resetDays ? streak : 0
}

// Hours left before an active streak resets to 0 - null when there's
// nothing to count down (no streak yet, or a frozen one that never
// resets). Used to show "resets in ..." under the streak badge.
export function streakResetHours(student, resetDays = DEFAULT_STREAK_RESET_DAYS, kind = 'training') {
  if (student[`${kind}StreakFrozen`]) return null
  if (effectiveStreak(student, resetDays, kind) <= 0) return null
  const elapsedHours = (Date.now() - new Date(student[`${kind}StreakUpdatedAt`]).getTime()) / 3600000
  return Math.max(0, resetDays * 24 - elapsedHours)
}

// Each entry in a contributions array (see streakContributionsField above)
// is either:
//   { id, type: 'training', trainingId, trainingName, at }  - one completed
//     training that added 1 to the streak (see setTrainingCompletion in
//     actions.js), or the community equivalent { type: 'log', hours,
//     communityType, at } (see CommunityHours.jsx)
//   { id, type: 'manual', value, by, byEmail, at }  - an admin directly
//     setting the streak to `value` (see updateStudentStreak), which
//     collapses the list down to just this one entry - later real
//     completions build back up from `value`, not from wherever the
//     organic streak had been before the override.
// Kept in parallel with the plain `{kind}Streak` number specifically so a
// later removal (a training deleted, or unchecked for this student) can
// find exactly which entry to take back out - see streakAfterRemoving.
export const DEFAULT_STREAK_CONTRIBUTIONS = []

export function findStreakContribution(contributions, predicate) {
  return (contributions || []).find(predicate) || null
}

// The streak count/contribution list implied once `target` is taken back
// out - recomputed from what's left rather than just decremented by one, so
// it comes out right regardless of whether `target` was the most recent
// contribution or one from the middle of the chain. A manual entry (there's
// at most one, always first) seeds the count; every other entry after it
// adds 1. `lastAt` is the new most-recent entry's timestamp (or null once
// the list is empty), for the caller to keep `{kind}StreakUpdatedAt` - and
// so the reset countdown - honest.
export function streakAfterRemoving(contributions, target) {
  const remaining = (contributions || []).filter((c) => c.id !== target.id)
  const streak = remaining.reduce((n, c) => (c.type === 'manual' ? c.value : n + 1), 0)
  const last = remaining[remaining.length - 1] || null
  return { streak, contributions: remaining, lastAt: last?.at ?? null }
}

// The attendance streak isn't a stored counter at all - unlike training/
// community, there's no discrete "completion" event to persist and later
// revert, just the plain fact of each session's recorded status. So it's
// computed fresh every time, straight off the same attendance records
// summarizeAttendance already uses: walk backward from the most recent
// session THIS student actually has a recorded status for, counting until
// (and not including) the first "absent". Sessions the student was never
// marked for at all are skipped rather than treated as a break - there's
// nothing to break with no recorded status. "excused" is skipped the same
// way - being excused shouldn't build the streak (nothing was actually
// attended) but shouldn't break it either, the way an unrelated absence
// would.
export function attendanceStreak(records, sessionById) {
  const sorted = records
    .map((r) => ({ status: r.status, date: sessionById[r.sessionId]?.date || '' }))
    .filter((r) => r.date)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
  let streak = 0
  for (const r of sorted) {
    if (r.status === 'absent') break
    if (r.status === 'excused') continue
    streak += 1
  }
  return streak
}

// One ranked board for any streak kind - training/community read the
// student's own stored counter (see effectiveStreak), attendance is
// computed live from `attendanceRecordsByStudent` (see attendanceStreak
// above, and the `sessionById` map it needs for each record's date).
export function streakBoard(students, kind, resetDays, attendanceRecordsByStudent = {}, sessionById = {}, taskStreaks = {}) {
  return students
    .map((s) => ({
      student: s,
      streak:
        kind === 'attendance'
          ? attendanceStreak(attendanceRecordsByStudent[s.id] || [], sessionById)
          : kind === 'tasks'
            ? taskStreaks[s.id] || 0
            : effectiveStreak(s, resetDays, kind),
    }))
    .sort((a, b) => b.streak - a.streak)
}

// Which visual tier a streak falls into (see StreakBadge) - ramps up fast
// since even a handful of completed trainings in a row is a real feat, and
// 10 (about the practical ceiling given how often trainings actually come
// up) gets the showiest treatment there is.
export function streakTier(streak) {
  if (streak >= 10) return 'legend'
  if (streak >= 7) return 'inferno'
  if (streak >= 5) return 'blaze'
  if (streak >= 2) return 'flame'
  if (streak >= 1) return 'spark'
  return 'none'
}
