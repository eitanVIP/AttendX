import { useEffect, useMemo, useState } from 'react'
import { collection, doc, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase'
import { migrateSessionAttendance } from './actions'
import { attendanceRecords } from './attendanceRecords'
import { checklistTemplates, normalizeMatch } from './matches'
import {
  DEFAULT_LOAN,
  NO_PLANS,
  countedRecords,
  normalizeProduct,
  normalizeStudent,
  remapStudentDivisions,
  skippedWeekStarts,
  sortByOrder,
  studentPlanAttendance,
  summarizeAttendance,
} from './calc'

const byName = (a, b) => (a.fullName || a.name || '').localeCompare(b.fullName || b.name || '')
const byDate = (a, b) => (a.date || '').localeCompare(b.date || '')

// `metadata: true` also reports `pending`: something in the list was changed on
// this device and has not been uploaded yet (for example with no signal).
function useCollection(path, { metadata = false } = {}) {
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [pending, setPending] = useState(false)

  useEffect(() => {
    if (!path) return
    setLoading(true)
    const unsubscribe = onSnapshot(
      collection(db, ...path),
      { includeMetadataChanges: metadata },
      (snap) => {
        // A snapshot that only reports the upload state leaves the documents as they are.
        if (!metadata || snap.docChanges().length > 0) setData(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
        setPending(snap.metadata.hasPendingWrites)
        setLoading(false)
      },
      (err) => {
        setError(err)
        setLoading(false)
      }
    )
    return unsubscribe
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(path)])

  return { data, loading, error, pending }
}

// Takes the whole team doc (not just its id) for two derived fields:
//
// - Any division/subdivision a student still references that the team no
//   longer defines is hidden on read. Settings rewrites students when the
//   structure changes, but this keeps a stale reference from surfacing
//   regardless of how it got there; the doc is corrected the next time the
//   student is edited or the structure is saved.
// - `active` / `autoInactive`: a student is active unless marked inactive
//   by hand or their attendance is under team.minAttendancePercent. The
//   auto rule always wins over a manual "active" - it's derived here, never
//   written, so it reverses by itself once attendance recovers. `status`
//   stays the stored (manual) value so the edit form round-trips it.
// `withPlans: false` for pages that only need the roster: attendance plans (and
// their weekly flags) are the one thing that makes this read every session.
export function useStudents(team, { withPlans = true } = {}) {
  const result = useCollection(team ? ['teams', team.id, 'students'] : null)
  const minPercent = team?.minAttendancePercent || 0
  const plans = team?.attendancePlans || NO_PLANS
  // Attendance is only read when something needs it: the minimum-attendance
  // rule, or attendance plans (which also drive the weekly flags).
  const needAttendance = minPercent > 0 || (withPlans && plans.length > 0)
  const { data: sessions, loading: attendanceLoading } = useSessions(needAttendance ? team.id : null)

  const data = useMemo(() => {
    const attendance = attendanceRecords(sessions)
    const sessionById = Object.fromEntries(sessions.map((s) => [s.id, s]))
    const skippedStarts = skippedWeekStarts(team?.skippedWeeks, team?.weekStartsOn)
    const recordsByStudent = {}
    for (const r of attendance) (recordsByStudent[r.studentId] ??= []).push(r)
    return sortByOrder(result.data, byName).map((raw) => {
      const base = normalizeStudent(raw)
      const student = { ...base, ...remapStudentDivisions(base, team) }
      const records = recordsByStudent[student.id] || []
      // With plans, attendance is judged per week against the student's own
      // plan (see studentPlanAttendance in calc.js).
      const planInfo = withPlans && plans.length
        ? studentPlanAttendance(student, records, sessionById, {
            plans,
            weekStartsOn: team?.weekStartsOn,
            flagWeeks: team?.attendanceFlagWeeks,
            skippedStarts,
          })
        : null
      const counted = countedRecords(records, sessionById, skippedStarts, team?.weekStartsOn)
      const percent = minPercent > 0 ? (planInfo ? planInfo.percent : summarizeAttendance(counted).percent) : null
      const autoInactive = percent !== null && percent < minPercent
      return {
        ...student,
        attendancePercent: percent,
        planInfo,
        skippedWeekStarts: skippedStarts,
        weekStartsOn: team?.weekStartsOn ?? 0,
        autoInactive,
        active: student.status !== 'inactive' && !autoInactive,
      }
    })
  }, [result.data, team, sessions, minPercent, plans, withPlans])

  return { ...result, data, loading: result.loading || (needAttendance && attendanceLoading) }
}

export function useTrainings(teamId) {
  const result = useCollection(teamId ? ['teams', teamId, 'trainings'] : null)
  const data = useMemo(() => sortByOrder(result.data, byName), [result.data])
  return { ...result, data }
}

// Sessions created before attendance moved onto the session doc (no
// `attendanceMigrated` flag) are migrated here, the first time any admin page
// loads them: see migrateSessionAttendance. `loading` stays true until each
// has been migrated (or failed), so no page renders their attendance as empty.
const migrationStarted = new Set()
const migrationFailed = new Set()

export function useSessions(teamId) {
  const result = useCollection(teamId ? ['teams', teamId, 'sessions'] : null)
  // By date - the Attendance page has no way to move a meeting by hand, so the
  // list always follows the calendar (same day: the order they were added).
  const data = useMemo(() => [...result.data].sort((a, b) => byDate(a, b) || (a.order ?? 0) - (b.order ?? 0)), [result.data])
  const [, retick] = useState(0)
  const unmigrated = useMemo(() => (result.loading ? [] : data.filter((s) => !s.attendanceMigrated)), [result.loading, data])

  useEffect(() => {
    for (const s of unmigrated) {
      const key = `${teamId}/${s.id}`
      if (migrationStarted.has(key)) continue
      migrationStarted.add(key)
      migrateSessionAttendance(teamId, s).catch(() => {
        migrationFailed.add(key)
        retick((n) => n + 1)
      })
    }
  }, [teamId, unmigrated])

  const pending = unmigrated.some((s) => !migrationFailed.has(`${teamId}/${s.id}`))
  return { ...result, data, loading: result.loading || pending }
}

export function useCommunityLogs(teamId) {
  return useCollection(teamId ? ['teams', teamId, 'communityLogs'] : null)
}

// Problems reported from the site (see lib/errorReport.js), newest first.
export function useErrors(teamId) {
  const result = useCollection(teamId ? ['teams', teamId, 'errors'] : null)
  const data = useMemo(() => [...result.data].sort((a, b) => (b.at || '').localeCompare(a.at || '')), [result.data])
  return { ...result, data }
}

// Recently deleted students, meetings and tasks (see lib/trash.js), newest first.
export function useTrash(teamId) {
  const result = useCollection(teamId ? ['teams', teamId, 'trash'] : null)
  const data = useMemo(() => [...result.data].sort((a, b) => (b.deletedAt || '').localeCompare(a.deletedAt || '')), [result.data])
  return { ...result, data }
}

export function useEvents(teamId) {
  const result = useCollection(teamId ? ['teams', teamId, 'events'] : null)
  const data = useMemo(() => [...result.data].sort(byDate), [result.data])
  return { ...result, data }
}

// Inventory and Orders are two views of one products collection - see
// normalizeProduct in calc.js for why a single shared doc is what makes
// them unable to drift into duplicate, unlinked entries.
export function useProducts(teamId) {
  const result = useCollection(teamId ? ['teams', teamId, 'products'] : null)
  const data = useMemo(() => result.data.map(normalizeProduct).sort(byName), [result.data])
  return { ...result, data }
}

// Pending product requests from the public request-a-product page (see
// src/pages/RequestOrder.jsx) - same doc shape as a product (plus
// requestedBy/requestedAt), so normalizeProduct fills in the same defaults.
export function useOrderRequests(teamId) {
  const result = useCollection(teamId ? ['teams', teamId, 'orderRequests'] : null)
  const data = useMemo(() => result.data.map(normalizeProduct).sort(byName), [result.data])
  return { ...result, data }
}

// Logged purchases (see logCart in actions.js) - newest first, so
// Orders' Bought table and the dashboard's budget section both see the
// latest one at the top without sorting it themselves.
export function usePurchases(teamId) {
  const result = useCollection(teamId ? ['teams', teamId, 'purchases'] : null)
  const data = useMemo(() => [...result.data].sort((a, b) => byDate(b, a)), [result.data])
  return { ...result, data }
}

// The system log (see logChange in actions.js) - newest first, so an admin
// checking in on it sees the latest changes without sorting themselves.
export function useLog(teamId) {
  const result = useCollection(teamId ? ['teams', teamId, 'log'] : null)
  const data = useMemo(() => [...result.data].sort((a, b) => (b.at || '').localeCompare(a.at || '')), [result.data])
  return { ...result, data }
}

// Admin view of every student's systems (see DEFAULT_SYSTEM in calc.js) -
// `needs` defaults to [] for a doc somehow missing it, same defensive
// normalization normalizeProduct does for products.
export function useSystems(teamId) {
  const result = useCollection(teamId ? ['teams', teamId, 'systems'] : null)
  const data = useMemo(() => result.data.map((s) => ({ needs: [], ...s })), [result.data])
  return { ...result, data }
}

// Loans to and from other teams (see Borrowing.jsx) - newest first by the
// day they went out. Admin only: firestore.rules grants students nothing
// here, so this only ever runs through the admin `db`.
export function useLoans(teamId) {
  const result = useCollection(teamId ? ['teams', teamId, 'loans'] : null)
  const data = useMemo(
    () => result.data.map((l) => ({ ...DEFAULT_LOAN, ...l })).sort((a, b) => (b.lentOn || '').localeCompare(a.lentOn || '')),
    [result.data]
  )
  return { ...result, data }
}

// Re-renders on a fixed cadence - for countdowns that should tick.
export function useNow(intervalMs) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs])
  return now
}

const DEFAULT_COMMUNITY_SETTINGS = { types: [], hoursTarget: 0 }

export function useCommunitySettings(teamId) {
  const [settings, setSettings] = useState(DEFAULT_COMMUNITY_SETTINGS)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!teamId) return
    setLoading(true)
    const unsubscribe = onSnapshot(
      doc(db, 'teams', teamId, 'settings', 'community'),
      (snap) => {
        setSettings(snap.exists() ? { ...DEFAULT_COMMUNITY_SETTINGS, ...snap.data() } : DEFAULT_COMMUNITY_SETTINGS)
        setLoading(false)
      },
      () => {
        setSettings(DEFAULT_COMMUNITY_SETTINGS)
        setLoading(false)
      }
    )
    return unsubscribe
  }, [teamId])

  return { settings, loading }
}

// The Competition tab (see lib/matches.js): the team's matches, newest date
// first within each group by the page, and the three pre-match checklists
// (the built-in ones until the team edits them).
export function useMatches(teamId) {
  const result = useCollection(teamId ? ['teams', teamId, 'matches'] : null, { metadata: true })
  const data = useMemo(() => result.data.map(normalizeMatch), [result.data])
  return { ...result, data }
}

// The team's Blue Alliance read key. It sits in teams/{id}/private/tba, which
// only admins can read (students have no rule for it), not under settings.
export function useTbaKey(teamId) {
  const [key, setKey] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!teamId) return
    setLoading(true)
    const unsubscribe = onSnapshot(
      doc(db, 'teams', teamId, 'private', 'tba'),
      (snap) => {
        setKey(snap.exists() ? snap.data().key || '' : '')
        setLoading(false)
      },
      () => {
        setKey('')
        setLoading(false)
      }
    )
    return unsubscribe
  }, [teamId])

  return { key, loading }
}

export function useMatchChecklists(teamId) {
  const [saved, setSaved] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!teamId) return
    setLoading(true)
    const unsubscribe = onSnapshot(
      doc(db, 'teams', teamId, 'settings', 'matchChecklists'),
      (snap) => {
        setSaved(snap.exists() ? snap.data() : null)
        setLoading(false)
      },
      () => {
        setSaved(null)
        setLoading(false)
      }
    )
    return unsubscribe
  }, [teamId])

  const templates = useMemo(() => checklistTemplates(saved), [saved])
  return { templates, loading }
}

// Attendance is stored on each session doc as `attendance: { [studentId]:
// status }` (see setAttendance in actions.js), so the sessions listener
// already carries every record - no per-session subcollection listeners.
// Reading the old teams/{id}/sessions/{id}/attendance docs one session at a
// time cost sessions x students reads on every page load.

export function useAllAttendance(teamId) {
  const { data: sessions, loading } = useSessions(teamId)
  const data = useMemo(() => attendanceRecords(sessions), [sessions])
  return { data, loading }
}

export function useStudentAttendance(teamId, studentId) {
  const { data: sessions, loading } = useSessions(teamId)
  const data = useMemo(() => attendanceRecords(sessions, studentId), [sessions, studentId])
  return { data, loading }
}
