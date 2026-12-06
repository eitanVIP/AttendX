import { addDoc, collection, deleteField, doc, updateDoc } from 'firebase/firestore'
import { auth, db } from '../../firebase'
import { streakContributionsField } from '../calc'
import { logChange } from './core'
import { trashAndDelete } from './trash'

export function addStudent(teamId, student) {
  return Promise.all([
    addDoc(collection(db, 'teams', teamId, 'students'), { ...student, order: Date.now() }),
    logChange(teamId, 'student', 'create', `Added student "${student.fullName}"`),
  ])
}

export function updateStudent(teamId, studentId, changes) {
  return Promise.all([
    updateDoc(doc(db, 'teams', teamId, 'students', studentId), {
      ...changes,
      // Clears the pre-multi-division fields off docs that still carry them
      // (see normalizeStudent in calc.js); a no-op on docs that don't.
      division: deleteField(),
      subdivision: deleteField(),
    }),
    logChange(teamId, 'student', 'update', `Updated student "${changes.fullName || studentId}"`),
  ])
}

// Takes the whole student (not just its id) - every call site already has
// it in hand from the row it's deleting, so the log can name it without an
// extra read.
export function deleteStudent(teamId, student) {
  const ref = doc(db, 'teams', teamId, 'students', student.id)
  return trashAndDelete(teamId, 'student', ref, student.fullName, `Deleted student "${student.fullName}"`)
}

// Admin-only edit to a student's training or community streak - either the
// count itself or the frozen flag (see the streak controls in
// StudentProfileView; attendance has no manual controls at all, since it's
// computed live rather than stored - see attendanceStreak in calc.js).
// Setting the count directly collapses that kind's contributions down to
// just one manual entry recording who set it to what and when (see
// DEFAULT_STREAK_CONTRIBUTIONS in calc.js) - later real completions build
// back up from there, and the breakdown under the streak badge shows the
// override instead of silently keeping old entries an admin just
// overwrote. Setting the count, or unfreezing, both refresh the timestamp
// so the new value isn't immediately wiped out by a stale gap the next
// time it's read. Takes the whole student (not just its id) so the manual
// contribution and the log entry can both name them.
export function updateStudentStreak(teamId, student, kind, changes) {
  const payload = { ...changes }
  const writes = []
  const streakField = `${kind}Streak`
  const frozenField = `${kind}StreakFrozen`
  const updatedAtField = `${kind}StreakUpdatedAt`
  if (streakField in payload) {
    const user = auth.currentUser
    const contribution = {
      id: crypto.randomUUID(),
      type: 'manual',
      value: payload[streakField],
      by: user?.uid || '',
      byEmail: user?.email || '',
      at: new Date().toISOString(),
    }
    payload[streakContributionsField(kind)] = [contribution]
    payload[updatedAtField] = contribution.at
    writes.push(logChange(teamId, 'streak', 'update', `Set ${student.fullName}'s ${kind} streak to ${payload[streakField]}`))
  } else if (payload[frozenField] === false) {
    payload[updatedAtField] = new Date().toISOString()
    writes.push(logChange(teamId, 'streak', 'update', `Unfroze ${student.fullName}'s ${kind} streak`))
  } else if (payload[frozenField] === true) {
    writes.push(logChange(teamId, 'streak', 'update', `Froze ${student.fullName}'s ${kind} streak`))
  }
  writes.push(updateDoc(doc(db, 'teams', teamId, 'students', student.id), payload))
  return Promise.all(writes)
}
