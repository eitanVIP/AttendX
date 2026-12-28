import { collection, doc, getDoc, getDocs } from 'firebase/firestore'
import { db } from '../firebase'
import { toPlain } from './plainData'

// Everything the app keeps under teams/{teamId}. The change log is optional
// because it is by far the biggest collection.
export const BACKUP_COLLECTIONS = ['students', 'sessions', 'trainings', 'events', 'products', 'purchases', 'systems', 'tasks', 'taskRequests', 'orderRequests', 'loans', 'communityLogs', 'matches', 'batteries', 'batteryReadings', 'siteAccounts', 'settings', 'trash']

export { toPlain }

// Reads the whole team (admins only - the rules already enforce that) into one
// object that can be saved as a file. Attendance of meetings recorded before it
// moved onto the meeting itself lives in a subcollection and is included.
export async function collectBackup(teamId, { withLog = false } = {}) {
  const teamSnap = await getDoc(doc(db, 'teams', teamId))
  const names = withLog ? [...BACKUP_COLLECTIONS, 'log'] : BACKUP_COLLECTIONS
  const collections = {}
  for (const name of names) {
    const snap = await getDocs(collection(db, 'teams', teamId, name))
    const rows = []
    for (const d of snap.docs) {
      const row = { id: d.id, data: toPlain(d.data()) }
      if (name === 'sessions' && !d.data().attendanceMigrated) {
        const att = await getDocs(collection(db, 'teams', teamId, 'sessions', d.id, 'attendance'))
        row.attendance = att.docs.map((a) => ({ id: a.id, data: toPlain(a.data()) }))
      }
      rows.push(row)
    }
    collections[name] = rows
  }
  return {
    app: 'AttendX',
    kind: 'team backup',
    exportedAt: new Date().toISOString(),
    teamId,
    team: toPlain(teamSnap.data() || {}),
    collections,
  }
}

export function downloadJSON(filename, object) {
  const blob = new Blob([JSON.stringify(object, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
