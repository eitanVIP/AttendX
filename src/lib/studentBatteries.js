import { addDoc, collection, onSnapshot } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { communityDb } from '../firebase'
import { logStudentChange } from './communityLog'
import { bySeasonThenLabel } from './batteries'

// The student side of the Batteries tab (MyBatteries.jsx). Students read
// through communityDb, the same connection the other student pages use, and
// can only ADD: a battery or a reading. firestore.rules allows exactly that.

// Every battery and every reading of the team, live. `loading` until the batteries have arrived.
export function useStudentBatteries(teamId) {
  const [state, setState] = useState({ batteries: [], readings: [], loading: true })
  useEffect(() => {
    if (!teamId) return undefined
    const keep = (key, sort) => (snap) => setState((s) => ({ ...s, [key]: sort(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), ...(key === 'batteries' && { loading: false }) }))
    const unsubBatteries = onSnapshot(collection(communityDb, 'teams', teamId, 'batteries'), keep('batteries', (list) => list.sort(bySeasonThenLabel)), () =>
      setState((s) => ({ ...s, loading: false }))
    )
    const unsubReadings = onSnapshot(collection(communityDb, 'teams', teamId, 'batteryReadings'), keep('readings', (list) => list))
    return () => {
      unsubBatteries()
      unsubReadings()
    }
  }, [teamId])
  return state
}

// Only the fields the rules allow; a student's battery always starts in use.
export async function addStudentBattery(teamId, battery, studentName) {
  await addDoc(collection(communityDb, 'teams', teamId, 'batteries'), {
    label: battery.label,
    season: battery.season || '',
    notes: battery.notes || '',
    retired: false,
    createdAt: new Date().toISOString(),
  })
  await logStudentChange(teamId, 'battery', 'create', `Added battery "${battery.label}"`, studentName)
}

export async function addStudentReading(teamId, reading, batteryLabel, studentName) {
  await addDoc(collection(communityDb, 'teams', teamId, 'batteryReadings'), {
    batteryId: reading.batteryId,
    date: reading.date,
    v0: reading.v0,
    v1: reading.v1,
    v2: reading.v2,
    resistance: reading.resistance,
    charge: reading.charge,
    at: new Date().toISOString(),
    by: studentName || '',
  })
  await logStudentChange(teamId, 'battery', 'create', `Logged a reading for battery "${batteryLabel}"`, studentName)
}
