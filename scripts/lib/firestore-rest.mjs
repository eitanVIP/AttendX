// Writing to the local Firestore EMULATOR over its REST API - and nowhere
// else. The address is fixed to this machine on purpose: nothing in here can
// be pointed at the live site, so a script that uses it can read the live data
// with the normal client and still never write to it.
import { DocumentReference, GeoPoint, Timestamp } from 'firebase/firestore'

export const EMULATOR_HOST = '127.0.0.1:8080'
export const EMULATOR_PROJECT = 'demo-attendx'
const BASE = `http://${EMULATOR_HOST}/v1/projects/${EMULATOR_PROJECT}/databases/(default)/documents`
const HEADERS = { 'Content-Type': 'application/json', Authorization: 'Bearer owner' } // "owner" skips the security rules in the emulator

// A JS value as Firestore's REST format (a Timestamp stays a timestamp, a
// number that is whole stays an integer, and so on).
export function toRestValue(value) {
  if (value === null || value === undefined) return { nullValue: null }
  if (typeof value === 'boolean') return { booleanValue: value }
  if (typeof value === 'number') return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value }
  if (typeof value === 'string') return { stringValue: value }
  if (value instanceof Timestamp) return { timestampValue: value.toDate().toISOString() }
  if (value instanceof GeoPoint) return { geoPointValue: { latitude: value.latitude, longitude: value.longitude } }
  if (value instanceof DocumentReference) return { referenceValue: `projects/${EMULATOR_PROJECT}/databases/(default)/documents/${value.path}` }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(toRestValue) } }
  if (typeof value === 'object') return { mapValue: { fields: toRestFields(value) } }
  throw new Error(`Cannot copy a value of type ${typeof value}`)
}

export function toRestFields(data) {
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, toRestValue(value)]))
}

const docUrl = (path) => `${BASE}/${path.split('/').map(encodeURIComponent).join('/')}`

export async function emulatorIsUp() {
  try {
    const res = await fetch(`http://${EMULATOR_HOST}/`)
    return res.ok
  } catch {
    return false
  }
}

// Deletes everything in the emulator (the documented emulator-only endpoint).
export async function emulatorWipe() {
  const res = await fetch(`http://${EMULATOR_HOST}/emulator/v1/projects/${EMULATOR_PROJECT}/databases/(default)/documents`, { method: 'DELETE' })
  if (!res.ok) throw new Error(`Could not clear the emulator (${res.status})`)
}

// Creates or replaces one document, e.g. emulatorWrite('teams/3211/students/abc', { fullName: '...' }).
export async function emulatorWrite(path, data) {
  const res = await fetch(docUrl(path), { method: 'PATCH', headers: HEADERS, body: JSON.stringify({ fields: toRestFields(data) }) })
  if (!res.ok) throw new Error(`Emulator refused ${path} (${res.status}): ${(await res.text()).slice(0, 200)}`)
}

// Deletes one document (a missing one is fine), e.g. emulatorDelete('teams/9001').
export async function emulatorDelete(path) {
  const res = await fetch(docUrl(path), { method: 'DELETE', headers: HEADERS })
  if (!res.ok && res.status !== 404) throw new Error(`Emulator refused to delete ${path} (${res.status})`)
}
