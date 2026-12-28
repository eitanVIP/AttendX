import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore'
import { db } from '../firebase'
import { migrateSessionAttendance } from './actions/sessions'
import { attendanceRecords } from './attendanceRecords'
import { bySeasonThenLabel } from './batteries'
import { checklistTemplates, normalizeMatch } from './matches'
import { NO_PLANS, countedRecords, skippedWeekStarts, studentPlanAttendance, summarizeAttendance } from './calc/attendance'
import { DEFAULT_LOAN } from './calc/inventory'
import { sortByOrder } from './calc/order'
import { normalizeProduct } from './calc/products'
import { normalizeStudent, remapStudentDivisions } from './calc/students'

const byName = (a, b) => (a.fullName || a.name || '').localeCompare(b.fullName || b.name || '')
const byDate = (a, b) => (a.date || '').localeCompare(b.date || '')
// Newest first by an ISO string field ('at', 'deletedAt', ...).
const newestBy = (field) => (a, b) => (b[field] || '').localeCompare(a[field] || '')

// --- Shared listeners ------------------------------------------------------
// Every hook below reads through one shared Firestore listener per collection
// or document, however many components ask for it: Dashboard alone used to
// open three listeners on `sessions` (useStudents, useSessions and
// useAllAttendance), and Settings three on `products`. Firestore shares the
// server side of identical queries anyway, so this isn't about reads - it's
// that each listener copied, sorted and re-rendered every snapshot on its own.
//
// A listener stays open for KEEP_OPEN_MS after its last user goes away, so
// moving between pages that read the same data (Dashboard -> Students) reuses
// it instead of closing it and opening it again.
const KEEP_OPEN_MS = 10_000
const EMPTY = []
const WAITING = { data: EMPTY, loading: true, error: null, pending: false }
const stores = new Map()

// `spec` is plain JSON (it is also the store's key):
// { doc: [...path] } or { collection: [...path], metadata?, newestBy?, limit? }.
function openListener(spec, emit) {
  if (spec.doc) {
    return onSnapshot(
      doc(db, ...spec.doc),
      (snap) => emit(() => ({ data: snap.exists() ? snap.data() : null, loading: false, error: null, pending: false })),
      (error) => emit(() => ({ data: null, loading: false, error, pending: false }), { stopped: true })
    )
  }
  const ref = collection(db, ...spec.collection)
  const source = spec.limit ? query(ref, orderBy(spec.newestBy, 'desc'), limit(spec.limit)) : ref
  return onSnapshot(
    source,
    // `metadata` also reports `pending`: something in the list was changed on
    // this device and has not been uploaded yet (for example with no signal).
    { includeMetadataChanges: !!spec.metadata },
    (snap) =>
      emit((previous) => ({
        // A snapshot that only reports the upload state leaves the documents as they are.
        data: previous.loading || snap.docChanges().length > 0 ? snap.docs.map((d) => ({ id: d.id, ...d.data() })) : previous.data,
        loading: false,
        error: null,
        pending: snap.metadata.hasPendingWrites,
      })),
    (error) => emit(() => ({ data: EMPTY, loading: false, error, pending: false }), { stopped: true })
  )
}

function subscribeToStore(key, onChange) {
  let store = stores.get(key)
  if (!store) {
    store = { snapshot: WAITING, listeners: new Set(), unsubscribe: null, closeTimer: null }
    stores.set(key, store)
  }
  clearTimeout(store.closeTimer)
  store.listeners.add(onChange)
  // Firestore ends a listener for good when it reports an error (a rule
  // refused it, the quota ran out): the next screen to ask opens a new one
  // instead of being handed that error forever.
  if (store.stopped) {
    store.unsubscribe = null
    store.stopped = false
  }
  if (!store.unsubscribe) {
    const opened = store
    opened.unsubscribe = openListener(JSON.parse(key), (next, { stopped = false } = {}) => {
      opened.snapshot = next(opened.snapshot)
      if (stopped) opened.stopped = true
      for (const listener of opened.listeners) listener()
    })
  }
  return () => {
    store.listeners.delete(onChange)
    if (store.listeners.size > 0) return
    store.closeTimer = setTimeout(() => {
      if (store.listeners.size > 0) return
      store.unsubscribe()
      stores.delete(key)
    }, KEEP_OPEN_MS)
  }
}

// `spec` null = nothing to read yet (no team): reports loading, like before.
function useShared(spec) {
  const key = spec ? JSON.stringify(spec) : null
  const subscribe = useCallback((onChange) => (key ? subscribeToStore(key, onChange) : () => {}), [key])
  const getSnapshot = () => (key ? stores.get(key)?.snapshot ?? WAITING : WAITING)
  return useSyncExternalStore(subscribe, getSnapshot)
}

// A whole collection as [{ id, ...data }]. `select` turns the raw list into
// what the page wants (sorted, normalised); it runs once per snapshot per
// component, and the result keeps its identity until the data changes.
function useCollection(path, { metadata = false, select } = {}) {
  const result = useShared(path ? { collection: path, ...(metadata && { metadata }) } : null)
  // `select` is a module-level function in every hook below, so the data is the only thing that changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const data = useMemo(() => (select ? select(result.data) : result.data), [result.data])
  return { ...result, data }
}

// The newest `max` documents by `field`, newest first - sorted and cut by
// Firestore, for collections that only grow (the system log).
function useNewest(path, field, max, select) {
  const result = useShared(path ? { collection: path, newestBy: field, limit: max } : null)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const data = useMemo(() => (select ? select(result.data) : result.data), [result.data])
  return { ...result, data }
}

// One document's data (null when it doesn't exist or can't be read).
export function useDocument(path) {
  return useShared(path ? { doc: path } : null)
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

const sortTrainings = (list) => sortByOrder(list, byName)
export function useTrainings(teamId) {
  return useCollection(teamId ? ['teams', teamId, 'trainings'] : null, { select: sortTrainings })
}

// Accounts on the team's website, copied in by scripts/lib/playground-sync.mjs.
// Empty for a team that doesn't use it. Admins only (names of students).
export function useSiteAccounts(teamId) {
  return useCollection(teamId ? ['teams', teamId, 'siteAccounts'] : null)
}

// Sessions created before attendance moved onto the session doc (no
// `attendanceMigrated` flag) are migrated here, the first time any admin page
// loads them: see migrateSessionAttendance. `loading` stays true until each
// has been migrated (or failed), so no page renders their attendance as empty.
const migrationStarted = new Set()
const migrationFailed = new Set()

// By date - the Attendance page has no way to move a meeting by hand, so the
// list always follows the calendar (same day: the order they were added).
const sortSessions = (list) => [...list].sort((a, b) => byDate(a, b) || (a.order ?? 0) - (b.order ?? 0))

export function useSessions(teamId) {
  const result = useCollection(teamId ? ['teams', teamId, 'sessions'] : null, { select: sortSessions })
  const { data } = result
  const [, retick] = useState(0)
  const unmigrated = useMemo(() => (result.loading ? EMPTY : data.filter((s) => !s.attendanceMigrated)), [result.loading, data])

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
  return { ...result, loading: result.loading || pending }
}

export function useCommunityLogs(teamId) {
  return useCollection(teamId ? ['teams', teamId, 'communityLogs'] : null)
}

// Problems reported from the site (see lib/errorReport.js), newest first.
const sortErrors = (list) => [...list].sort(newestBy('at'))
export function useErrors(teamId) {
  return useCollection(teamId ? ['teams', teamId, 'errors'] : null, { select: sortErrors })
}

// Recently deleted students, meetings and tasks (see lib/trash.js), newest first.
const sortTrash = (list) => [...list].sort(newestBy('deletedAt'))
export function useTrash(teamId) {
  return useCollection(teamId ? ['teams', teamId, 'trash'] : null, { select: sortTrash })
}

const sortEvents = (list) => [...list].sort(byDate)
export function useEvents(teamId) {
  return useCollection(teamId ? ['teams', teamId, 'events'] : null, { select: sortEvents })
}

// Inventory and Orders are two views of one products collection - see
// normalizeProduct in calc.js for why a single shared doc is what makes
// them unable to drift into duplicate, unlinked entries.
const normalizeProducts = (list) => list.map(normalizeProduct).sort(byName)
export function useProducts(teamId) {
  return useCollection(teamId ? ['teams', teamId, 'products'] : null, { select: normalizeProducts })
}

// Pending product requests from the public request-a-product page (see
// src/pages/RequestOrder.jsx) - same doc shape as a product (plus
// requestedBy/requestedAt), so normalizeProduct fills in the same defaults.
export function useOrderRequests(teamId) {
  return useCollection(teamId ? ['teams', teamId, 'orderRequests'] : null, { select: normalizeProducts })
}

// Logged purchases (see logCart in actions.js) - newest first, so
// Orders' Bought table and the dashboard's budget section both see the
// latest one at the top without sorting it themselves.
const sortPurchases = (list) => [...list].sort((a, b) => byDate(b, a))
export function usePurchases(teamId) {
  return useCollection(teamId ? ['teams', teamId, 'purchases'] : null, { select: sortPurchases })
}

// The system log (see logChange in actions.js), newest first. Every write in
// the app adds an entry, so this is the fastest-growing collection: only the
// newest `max` are read (SystemLog's "Show more" raises it).
export const LOG_PAGE_SIZE = 200
export function useLog(teamId, max = LOG_PAGE_SIZE) {
  return useNewest(teamId ? ['teams', teamId, 'log'] : null, 'at', max)
}

// Admin view of every student's systems (see DEFAULT_SYSTEM in calc.js) -
// `needs` defaults to [] for a doc somehow missing it, same defensive
// normalization normalizeProduct does for products.
const normalizeSystems = (list) => list.map((s) => ({ needs: [], ...s }))
export function useSystems(teamId) {
  return useCollection(teamId ? ['teams', teamId, 'systems'] : null, { select: normalizeSystems })
}

// Loans to and from other teams (see Borrowing.jsx) - newest first by the
// day they went out. Admin only: firestore.rules grants students nothing
// here, so this only ever runs through the admin `db`.
const normalizeLoans = (list) => list.map((l) => ({ ...DEFAULT_LOAN, ...l })).sort(newestBy('lentOn'))
export function useLoans(teamId) {
  return useCollection(teamId ? ['teams', teamId, 'loans'] : null, { select: normalizeLoans })
}

// Batteries and their logged readings (see Batteries.jsx). Admin only: the
// rules give students nothing under these two collections.
const sortBatteries = (list) => list.slice().sort((a, b) => bySeasonThenLabel(a, b))
export function useBatteries(teamId) {
  return useCollection(teamId ? ['teams', teamId, 'batteries'] : null, { select: sortBatteries })
}
export function useBatteryReadings(teamId) {
  return useCollection(teamId ? ['teams', teamId, 'batteryReadings'] : null)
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
  const { data, loading } = useDocument(teamId ? ['teams', teamId, 'settings', 'community'] : null)
  const settings = useMemo(() => (data ? { ...DEFAULT_COMMUNITY_SETTINGS, ...data } : DEFAULT_COMMUNITY_SETTINGS), [data])
  return { settings, loading }
}

const NO_MENTORS = []
export function useMentors(teamId) {
  const { data, loading } = useDocument(teamId ? ['teams', teamId, 'settings', 'mentors'] : null)
  return { mentors: data?.mentors || NO_MENTORS, loading }
}

// The Competition tab (see lib/matches.js): the team's matches, newest date
// first within each group by the page, and the three pre-match checklists
// (the built-in ones until the team edits them).
const normalizeMatches = (list) => list.map(normalizeMatch)
export function useMatches(teamId) {
  return useCollection(teamId ? ['teams', teamId, 'matches'] : null, { metadata: true, select: normalizeMatches })
}

// The team's Blue Alliance read key. It sits in teams/{id}/private/tba, which
// only admins can read (students have no rule for it), not under settings.
export function useTbaKey(teamId) {
  const { data, loading } = useDocument(teamId ? ['teams', teamId, 'private', 'tba'] : null)
  return { key: data?.key || '', loading }
}

export function useMatchChecklists(teamId) {
  const { data, loading } = useDocument(teamId ? ['teams', teamId, 'settings', 'matchChecklists'] : null)
  const templates = useMemo(() => checklistTemplates(data), [data])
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
