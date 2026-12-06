import { addDoc, arrayRemove, arrayUnion, collection, deleteField, doc, getDocs, query, updateDoc, where } from 'firebase/firestore'
import { db } from '../../firebase'
import { DEFAULT_STREAK_RESET_DAYS, effectiveStreak, findStreakContribution, streakAfterRemoving, trainingCompletionCascade } from '../calc'
import { deleteCalendarEvent } from '../googleCalendar'
import { commitAll, logChange, logEntry } from './core'
import { syncDocCalendarEvent } from './calendar'

// Sub-trainings (training.parentTrainingId) never get their own calendar
// event - they're a detail view under their parent's own row, not a
// deadline of their own the team needs a reminder for (see
// isCountableTraining in calc.js for the same exclusion elsewhere).
export async function addTraining(teamId, training) {
  const ref = await addDoc(collection(db, 'teams', teamId, 'trainings'), {
    completedStudentIds: [],
    ...training,
    order: Date.now(),
  })
  const kind = training.category === 'professional' ? 'certification' : 'training'
  await Promise.all([
    logChange(teamId, 'training', 'create', `Added ${kind} "${training.name}"`),
    training.parentTrainingId
      ? null
      : syncDocCalendarEvent(ref, { title: `${kind === 'certification' ? 'Certification' : 'Training'} due: ${training.name}`, date: training.targetDate }),
  ])
  return ref
}

// `previous` (the training as it was before this edit) is what lets a date
// change follow its already-linked Google Calendar event, same as
// updateEvent above - Certifications.jsx/Trainings.jsx both already have
// the row they're editing at the call site.
export function updateTraining(teamId, trainingId, changes, previous) {
  const ref = doc(db, 'teams', teamId, 'trainings', trainingId)
  const kind = (changes.category ?? previous?.category) === 'professional' ? 'Certification' : 'Training'
  return Promise.all([
    updateDoc(ref, changes),
    logChange(teamId, 'training', 'update', `Updated training "${changes.name || trainingId}"`),
    previous?.parentTrainingId
      ? null
      : syncDocCalendarEvent(ref, {
          title: `${kind} due: ${changes.name ?? previous?.name}`,
          date: 'targetDate' in changes ? changes.targetDate : previous?.targetDate,
          previousEventId: previous?.googleCalendarEventId,
        }),
  ])
}

// Catches up every event/training/certification that already has a due
// date onto the now-connected Google Calendar - the "Add every existing
// date" button in Settings, for turning the feature on after some dates
// already exist, or for anything created while nobody happened to be
// connected (see syncDocCalendarEvent above for why that can happen with
// a client-side-only connection). Safe to run again later too: an item
// that already has a googleCalendarEventId gets that same event updated
// in place rather than a duplicate. Skips sub-trainings, same as every
// other write above.
// One at a time, not all at once: Google rate-limits calendar writes per
// second, and a burst of dozens of parallel requests is what tripped it.
// Returns how many were synced and how many failed.
export async function syncAllDatesToCalendar(teamId, { events, trainings }) {
  const jobs = [
    ...events
      .filter((e) => e.date)
      .map((e) => [
        doc(db, 'teams', teamId, 'events', e.id),
        { title: e.name, date: e.date, previousEventId: e.googleCalendarEventId },
      ]),
    ...trainings
      .filter((t) => t.targetDate && !t.parentTrainingId)
      .map((t) => [
        doc(db, 'teams', teamId, 'trainings', t.id),
        {
          title: `${t.category === 'professional' ? 'Certification' : 'Training'} due: ${t.name}`,
          date: t.targetDate,
          previousEventId: t.googleCalendarEventId,
        },
      ]),
  ]
  let failed = 0
  for (const [ref, args] of jobs) {
    if (!(await syncDocCalendarEvent(ref, args))) failed += 1
  }
  return { synced: jobs.length - failed, failed }
}

// Takes the whole training (not an id) for two reasons: the log can name it
// without an extra read, and every student's streak has to be checked for a
// contribution pointing at it - deleting a training a student was credited
// for reverts their streak by exactly that one completion (see
// streakAfterRemoving in calc.js), same as unchecking it would (see
// setTrainingCompletion below), just applied to everyone who had it at
// once. Reads the whole roster because there's no query for "students whose
// streakContributions array contains an entry with this trainingId" -
// arrays of objects can't be queried that specifically - so this is the
// same full-roster-scan pattern updateTeamStructure already uses to fix up
// students on a structural change.
//
// `subTrainings` (a training's own children, if it has any - the caller
// already has the full collection live from useTrainings) fall with their
// parent rather than being left behind as orphans nothing can reach any
// more. None of them need their own streak-contribution check: a
// sub-training's own completion never earns credit directly (see
// trainingCompletionCascade in calc.js), only `training`'s own id can
// appear in a contribution, whether or not it has sub-trainings.
export async function deleteTraining(teamId, training, subTrainings = []) {
  const studentsSnap = await getDocs(collection(db, 'teams', teamId, 'students'))
  const writes = [(batch) => batch.delete(doc(db, 'teams', teamId, 'trainings', training.id))]
  for (const sub of subTrainings) {
    writes.push((batch) => batch.delete(doc(db, 'teams', teamId, 'trainings', sub.id)))
  }
  for (const d of studentsSnap.docs) {
    const student = { id: d.id, ...d.data() }
    const contribution = findStreakContribution(
      student.streakContributions,
      (c) => c.type === 'training' && c.trainingId === training.id
    )
    if (!contribution) continue
    const { streak, lastAt } = streakAfterRemoving(student.streakContributions, contribution)
    writes.push((batch) =>
      batch.update(d.ref, {
        streakContributions: arrayRemove(contribution),
        trainingStreak: streak,
        trainingStreakUpdatedAt: lastAt || deleteField(),
      })
    )
  }
  // Certifications that required this training (or its sub-trainings) stop
  // listing it, so a cert is never left waiting on something that's gone.
  for (const gone of [training, ...subTrainings]) {
    const certs = await getDocs(query(collection(db, 'teams', teamId, 'trainings'), where('requiredTrainingIds', 'array-contains', gone.id)))
    for (const c of certs.docs) writes.push((batch) => batch.update(c.ref, { requiredTrainingIds: arrayRemove(gone.id) }))
  }
  const kind = training.category === 'professional' ? 'certification' : training.parentTrainingId ? 'sub-training' : 'training'
  const withSubs = subTrainings.length > 0 ? ` and its ${subTrainings.length} sub-training${subTrainings.length === 1 ? '' : 's'}` : ''
  writes.push((batch) =>
    batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('training', 'delete', `Deleted ${kind} "${training.name}"${withSubs}`))
  )
  // Sub-trainings never have their own calendar event (see addTraining) -
  // only `training`'s own id needs cleaning up here even when it's
  // bringing subTrainings down with it.
  await Promise.all([commitAll(writes), deleteCalendarEvent(training.googleCalendarEventId)])
}

// Checking a training off also advances the student's training streak (see
// effectiveStreak in calc.js) and records which training earned it (see
// DEFAULT_STREAK_CONTRIBUTIONS in calc.js) - that's what lets the streak
// badge on a profile be clicked open into a breakdown of what counted, and
// what lets unchecking (below) or deleting the training (deleteTraining
// above) find exactly the right entry to revert. Takes the whole training
// and student (rather than just ids) since the caller already has both
// live from useTrainings/useStudents - reading them fresh here would mean a
// transaction, and Firestore transactions skip the local-cache optimistic
// echo plain updateDoc gets, which would make the checkbox itself feel
// laggy.
//
// `allTrainings` (every training/sub-training this team has, also already
// in hand from useTrainings) is what lets a sub-training and its parent
// stay in sync - see trainingCompletionCascade in calc.js, which this just
// turns into the actual writes: every training whose completedStudentIds
// changes as a result, and which single one of those (if any - toggling a
// sub-training that doesn't happen to finish or unfinish every sibling
// changes nothing else) is the training whose streak contribution should
// change. Omitting it (or passing just [training]) falls back to the
// pre-sub-trainings behaviour of only ever touching `training` itself.
export function setTrainingCompletion(
  teamId,
  training,
  student,
  completed,
  resetDays = DEFAULT_STREAK_RESET_DAYS,
  allTrainings = [training]
) {
  const { changes, streakTarget } = trainingCompletionCascade(allTrainings, training, student, completed)
  const writes = changes.map(({ training: t, completed: c }) =>
    updateDoc(doc(db, 'teams', teamId, 'trainings', t.id), {
      completedStudentIds: c ? arrayUnion(student.id) : arrayRemove(student.id),
    })
  )
  if (streakTarget?.completed) {
    const { training: earned } = streakTarget
    const contribution = {
      id: crypto.randomUUID(),
      type: 'training',
      trainingId: earned.id,
      trainingName: earned.name,
      at: new Date().toISOString(),
    }
    writes.push(
      updateDoc(doc(db, 'teams', teamId, 'students', student.id), {
        trainingStreak: effectiveStreak(student, resetDays) + 1,
        trainingStreakUpdatedAt: contribution.at,
        streakContributions: arrayUnion(contribution),
      })
    )
    writes.push(logChange(teamId, 'trainingCompletion', 'update', `Marked ${student.fullName} as completing "${earned.name}"`))
  } else if (streakTarget) {
    const { training: reverted } = streakTarget
    // Only reverts the streak if this training is actually still one of
    // this student's contributions - toggling a checkbox that's already in
    // whatever state it's headed to (a stale click, a race between two
    // admins) shouldn't silently eat another streak day it didn't earn.
    const contribution = findStreakContribution(
      student.streakContributions,
      (c) => c.type === 'training' && c.trainingId === reverted.id
    )
    if (contribution) {
      const { streak, lastAt } = streakAfterRemoving(student.streakContributions, contribution)
      writes.push(
        updateDoc(doc(db, 'teams', teamId, 'students', student.id), {
          streakContributions: arrayRemove(contribution),
          trainingStreak: streak,
          trainingStreakUpdatedAt: lastAt || deleteField(),
        })
      )
    }
    writes.push(logChange(teamId, 'trainingCompletion', 'update', `Unmarked ${student.fullName}'s completion of "${reverted.name}"`))
  } else {
    writes.push(
      logChange(
        teamId,
        'trainingCompletion',
        'update',
        `${completed ? 'Marked' : 'Unmarked'} ${student.fullName}${completed ? ' as completing' : "'s completion of"} "${training.name}"`
      )
    )
  }
  return Promise.all(writes)
}
