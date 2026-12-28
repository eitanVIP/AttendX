import { collection, doc } from 'firebase/firestore'
import { db } from '../../firebase'
import { commitAll, logEntry } from './core'

export function updateMentors(teamId, mentors) {
  return commitAll([
    (batch) => batch.set(doc(db, 'teams', teamId, 'settings', 'mentors'), { mentors }),
    (batch) => batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('team', 'update', 'Updated the mentors list')),
  ])
}
