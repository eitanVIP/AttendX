// Reading a team from the OLD site. This file is the only one that holds the
// old site's database, and it imports no function that can write.
import { collection, doc, getDocFromServer, getDocsFromServer } from 'firebase/firestore'

// Everything stored under teams/{teamId}. team-copy.test.js fails if the app
// starts using a collection that isn't listed here.
export const TEAM_COLLECTIONS = [
  'students', 'sessions', 'trainings', 'events', 'matches', 'products', 'purchases', 'orderRequests', 'systems',
  'tasks', 'taskRequests', 'loans', 'batteries', 'batteryReadings', 'communityLogs', 'siteAccounts', 'settings', 'private',
  'trash', 'errors', 'log',
]

// -> { docs: Map(path -> data), counts: { name: n } }, or null when there's no such team.
// Also used to read the new site back, so both sides are read the same way.
export async function readTeam(db, teamId, onProgress = () => {}) {
  const docs = new Map()
  const counts = {}
  const teamSnap = await getDocFromServer(doc(db, 'teams', teamId))
  if (!teamSnap.exists()) return null
  docs.set(`teams/${teamId}`, teamSnap.data())

  for (const name of TEAM_COLLECTIONS) {
    const snap = await getDocsFromServer(collection(db, 'teams', teamId, name))
    for (const d of snap.docs) docs.set(d.ref.path, d.data())
    counts[name] = snap.size
    if (name === 'sessions') {
      // Old meetings keep attendance in a subcollection of their own.
      let attendance = 0
      for (let i = 0; i < snap.docs.length; i += 10) {
        const parts = await Promise.all(snap.docs.slice(i, i + 10).map((d) => getDocsFromServer(collection(d.ref, 'attendance'))))
        for (const part of parts) {
          attendance += part.size
          for (const a of part.docs) docs.set(a.ref.path, a.data())
        }
      }
      counts['sessions/attendance'] = attendance
    }
    onProgress(name, counts[name])
  }
  return { docs, counts }
}
