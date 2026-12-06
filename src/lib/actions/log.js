import { doc } from 'firebase/firestore'
import { db } from '../../firebase'
import { commitAll, purgeOlderThan } from './core'

// Clears every log entry older than `retentionDays` - triggered the one place
// an admin is actually looking at the log: when the System Log page itself
// mounts (see SystemLog.jsx).
export function purgeOldLogEntries(teamId, retentionDays) {
  return purgeOlderThan(teamId, 'log', 'at', retentionDays)
}

// See lib/errorReport.js. Cleared by an admin, and anything over a month old
// goes when the list is opened.
export const ERROR_RETENTION_DAYS = 30

export async function clearErrors(teamId, errors) {
  await commitAll(errors.map((e) => (batch) => batch.delete(doc(db, 'teams', teamId, 'errors', e.id))))
}

export function purgeOldErrors(teamId) {
  return purgeOlderThan(teamId, 'errors', 'at', ERROR_RETENTION_DAYS)
}
