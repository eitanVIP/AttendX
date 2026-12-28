import { collection, deleteField, doc } from 'firebase/firestore'
import { auth, db } from '../../firebase'
import { commitAll, logEntry } from './core'

// Which student a website account belongs to. Until a mentor picks one,
// nothing that account does on the website reaches AttendX.
export function linkSiteAccount(teamId, account, student) {
  return commitAll([
    (batch) =>
      batch.update(doc(db, 'teams', teamId, 'siteAccounts', account.id), {
        studentId: student?.id || deleteField(),
        linkedBy: auth.currentUser?.email || '',
      }),
    (batch) =>
      batch.set(
        doc(collection(db, 'teams', teamId, 'log')),
        logEntry('student', 'update', student ? `Matched website account @${account.username} to ${student.fullName}` : `Unmatched website account @${account.username}`)
      ),
  ])
}
