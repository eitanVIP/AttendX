import { addDoc, collection, deleteField, doc, FieldPath, getDocs, updateDoc, writeBatch } from 'firebase/firestore'
import { db } from '../../firebase'
import { sessionTitle } from '../sessionTitle'
import { logChange } from './core'
import { trashAndDelete } from './trash'

export function addSession(teamId, session) {
  return Promise.all([
    addDoc(collection(db, 'teams', teamId, 'sessions'), { ...session, order: Date.now(), attendanceMigrated: true }),
    logChange(teamId, 'session', 'create', `Added session "${sessionTitle(session)}" (${session.date})`),
  ])
}

export function updateSession(teamId, sessionId, changes) {
  return Promise.all([
    updateDoc(doc(db, 'teams', teamId, 'sessions', sessionId), changes),
    logChange(teamId, 'session', 'update', `Updated session "${changes.name || sessionId}"`),
  ])
}

// Records which tasks were done at a meeting: `tasksDone` is a list of
// { id, title } (see lib/sessionTasks.js). It only notes them on the session -
// it never changes the tasks themselves, which keep their own status and
// finish-approval flow on the Tasks tab.
export function setSessionTasks(teamId, session, tasksDone) {
  const what = tasksDone.length === 1 ? '1 task' : `${tasksDone.length} tasks`
  return Promise.all([
    updateDoc(doc(db, 'teams', teamId, 'sessions', session.id), { tasksDone }),
    logChange(teamId, 'session', 'update', tasksDone.length ? `Recorded ${what} done at "${sessionTitle(session)}"` : `Cleared the tasks done at "${sessionTitle(session)}"`),
  ])
}

// Takes the whole session (not just its id) - Sessions.jsx already has it
// at the call site, so the log can name it without an extra read.
export function deleteSession(teamId, session) {
  const ref = doc(db, 'teams', teamId, 'sessions', session.id)
  return trashAndDelete(teamId, 'session', ref, `${sessionTitle(session)} (${session.date})`, `Deleted session "${sessionTitle(session)}" (${session.date}) and its attendance`)
}

// Sessions made before attendance moved onto the session doc have no
// `attendanceMigrated` flag. useSessions calls this once per such session:
// it copies the old attendance subcollection docs into the `attendance` map
// and sets the flag. A student already in the map is skipped (a newer mark
// wins), so it is safe to run twice or from two admins at once.
export async function migrateSessionAttendance(teamId, session) {
  const sessionRef = doc(db, 'teams', teamId, 'sessions', session.id)
  const old = await getDocs(collection(sessionRef, 'attendance'))
  const fields = []
  for (const d of old.docs) {
    const { status } = d.data()
    if (status && !(d.id in (session.attendance || {}))) fields.push(new FieldPath('attendance', d.id), status)
  }
  return updateDoc(sessionRef, 'attendanceMigrated', true, ...fields)
}

// Takes the whole session and student (not just ids) purely so the log can
// name both without an extra read - Sessions.jsx already has them live from
// useSessions/useStudents at the one call site.
//
// Attendance lives only in the `attendance` map on the session doc (see
// attendanceRecords.js). Until December 2026 each mark was also copied to the
// old sessions/{id}/attendance subcollection, so a rollback to a build from
// before October 2026 kept working; nothing reads those docs any more except
// migrateSessionAttendance (for sessions still without the flag) and the
// backup of such sessions.
export function setAttendance(teamId, session, student, status) {
  const sessionRef = doc(db, 'teams', teamId, 'sessions', session.id)
  return Promise.all([
    updateDoc(sessionRef, new FieldPath('attendance', student.id), status),
    logChange(teamId, 'attendance', 'update', `Marked ${student.fullName} ${status} for "${sessionTitle(session)}"`),
  ])
}

// Marks several students with the same status in one go (one write batch and
// one log line), for "everyone who is here" on a phone while a meeting runs.
export async function setAttendanceBulk(teamId, session, students, status) {
  if (students.length === 0) return
  const sessionRef = doc(db, 'teams', teamId, 'sessions', session.id)
  const batch = writeBatch(db)
  const fields = students.flatMap((s) => [new FieldPath('attendance', s.id), status])
  batch.update(sessionRef, ...fields)
  await batch.commit()
  await logChange(teamId, 'attendance', 'update', `Marked ${students.length} students ${status} for "${sessionTitle(session)}"`)
}

export function clearAttendance(teamId, session, student) {
  const sessionRef = doc(db, 'teams', teamId, 'sessions', session.id)
  return Promise.all([
    updateDoc(sessionRef, new FieldPath('attendance', student.id), deleteField()),
    logChange(teamId, 'attendance', 'update', `Cleared ${student.fullName}'s attendance for "${sessionTitle(session)}"`),
  ])
}
