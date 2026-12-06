import { deleteDoc, doc, setDoc } from 'firebase/firestore'
import { db } from '../../firebase'
import { logChange } from './core'

// Community-hours settings (target hours + the list of community types
// admins define) live in their own doc rather than on the main team doc, so
// firestore.rules can let verified students read just this - not the admin
// codes and other settings that live on teams/{teamId} itself.
export function setCommunitySettings(teamId, changes) {
  return Promise.all([
    setDoc(doc(db, 'teams', teamId, 'settings', 'community'), changes, { merge: true }),
    logChange(teamId, 'communitySettings', 'update', 'Updated community-hours settings'),
  ])
}

// Takes the whole log entry (not just its id) purely so the audit trail can
// say what was deleted - the caller (StudentProfile.jsx) already has it in
// hand from the table row, so this costs no extra read.
export function deleteCommunityLog(teamId, log) {
  return Promise.all([
    deleteDoc(doc(db, 'teams', teamId, 'communityLogs', log.id)),
    logChange(teamId, 'communityLog', 'delete', `Deleted a community-hours entry (${log.hours}h, ${log.type}, ${log.date})`),
  ])
}
