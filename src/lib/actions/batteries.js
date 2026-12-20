import { collection, doc, getDocs, query, where } from 'firebase/firestore'
import { auth, db } from '../../firebase'
import { commitAll, logEntry } from './core'

// Batteries and their readings (see Batteries.jsx and lib/batteries.js).
// Every write ends with a system-log entry, same as the other pages.
export function addBattery(teamId, battery) {
  return commitAll([
    (batch) => batch.set(doc(collection(db, 'teams', teamId, 'batteries')), { ...battery, createdAt: new Date().toISOString() }),
    (batch) => batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('battery', 'create', `Added battery "${battery.label}"`)),
  ])
}

export function updateBattery(teamId, batteryId, battery, summary = null) {
  return commitAll([
    (batch) => batch.update(doc(db, 'teams', teamId, 'batteries', batteryId), battery),
    (batch) =>
      batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('battery', 'update', summary || `Updated battery "${battery.label}"`)),
  ])
}

// Deleting a battery deletes its readings too, so none are left pointing at nothing.
export async function deleteBattery(teamId, battery) {
  const snap = await getDocs(query(collection(db, 'teams', teamId, 'batteryReadings'), where('batteryId', '==', battery.id)))
  return commitAll([
    (batch) => batch.delete(doc(db, 'teams', teamId, 'batteries', battery.id)),
    ...snap.docs.map((d) => (batch) => batch.delete(d.ref)),
    (batch) =>
      batch.set(
        doc(collection(db, 'teams', teamId, 'log')),
        logEntry('battery', 'delete', `Deleted battery "${battery.label}" and its ${snap.size} readings`)
      ),
  ])
}

export function addBatteryReading(teamId, reading, label) {
  return commitAll([
    (batch) => batch.set(doc(collection(db, 'teams', teamId, 'batteryReadings')), { ...reading, at: new Date().toISOString(), by: auth.currentUser?.email || '' }),
    (batch) => batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('battery', 'create', `Logged a reading for battery "${label}"`)),
  ])
}

export function updateBatteryReading(teamId, readingId, reading, label) {
  return commitAll([
    (batch) => batch.update(doc(db, 'teams', teamId, 'batteryReadings', readingId), reading),
    (batch) => batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('battery', 'update', `Edited a reading of battery "${label}"`)),
  ])
}

export function deleteBatteryReading(teamId, readingId, label) {
  return commitAll([
    (batch) => batch.delete(doc(db, 'teams', teamId, 'batteryReadings', readingId)),
    (batch) => batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('battery', 'delete', `Deleted a reading of battery "${label}"`)),
  ])
}
