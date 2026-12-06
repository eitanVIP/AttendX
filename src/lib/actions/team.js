import { collection, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore'
import { db } from '../../firebase'
import { DEFAULT_STREAK_RESET_DAYS } from '../calc/constants'
import { DEFAULT_CURRENCY_RATES } from '../currency'
import { commitAll, logChange } from './core'
import { setCommunitySettings } from './community'

// Mirrors just what the student area needs to read - the request-a-product
// form's own fields, the team name shown in its header, and the division
// structure My Profile needs to group a student's own certs/trainings and
// judge their auto-inactive status - not the admin join codes and
// everything else that lives on teams/{teamId} itself. Firestore rules
// can't expose part of a document, so this is its own doc under settings/
// (same reasoning as setCommunitySettings below), which firestore.rules
// lets a student read while the team doc stays admin-only.
const PRODUCT_SETTINGS_FIELDS = [
  'categories',
  'subcategories',
  'suppliers',
  'attendancePlans',
  'weekStartsOn',
  'attendanceFlagWeeks',
  'skippedWeeks',
  'productTypes',
  'currencyRates',
  'name',
  'divisions',
  'subdivisionsByDivision',
  'minAttendancePercent',
  'streakResetDays',
]

export function productSettingsMirror(changes) {
  const mirror = {}
  for (const key of PRODUCT_SETTINGS_FIELDS) {
    if (key in changes) mirror[key] = changes[key]
  }
  return mirror
}

// Keeps teams/{teamId}/settings/products in sync with whatever the team doc
// currently has for PRODUCT_SETTINGS_FIELDS - always merges the current
// values in, not just when the mirror doc is missing outright, so a field
// added to that list after a team's mirror doc already existed (e.g.
// divisions, added after name) still shows up without needing an admin to
// happen to re-save the section that owns it. Called once per team per
// admin session (see AuthContext), and right after creating/cloning a team,
// so the student area is never left reading a stale or incomplete mirror.
export async function ensureProductSettingsMirror(team) {
  const ref = doc(db, 'teams', team.id, 'settings', 'products')
  await setDoc(
    ref,
    {
      categories: team.categories || [],
      subcategories: team.subcategories || {},
      suppliers: team.suppliers || [],
      attendancePlans: team.attendancePlans || [],
      weekStartsOn: team.weekStartsOn ?? 0,
      attendanceFlagWeeks: team.attendanceFlagWeeks ?? 4,
      skippedWeeks: team.skippedWeeks || [],
      productTypes: team.productTypes || [],
      currencyRates: team.currencyRates || DEFAULT_CURRENCY_RATES,
      name: team.name || '',
      divisions: team.divisions || [],
      subdivisionsByDivision: team.subdivisionsByDivision || {},
      minAttendancePercent: team.minAttendancePercent || 0,
      streakResetDays: team.streakResetDays || DEFAULT_STREAK_RESET_DAYS,
    },
    { merge: true }
  )
}

export function updateTeam(teamId, changes) {
  const mirror = productSettingsMirror(changes)
  const writes = [
    updateDoc(doc(db, 'teams', teamId), changes),
    logChange(teamId, 'team', 'update', `Updated team settings (${Object.keys(changes).join(', ')})`),
  ]
  if (Object.keys(mirror).length) {
    writes.push(setDoc(doc(db, 'teams', teamId, 'settings', 'products'), mirror, { merge: true }))
  }
  return Promise.all(writes)
}

// The two halves of "clone a team": read everything the new team should
// copy off the source (requires the caller already has hasAccess to it -
// see cloneTeam in AuthContext, which arranges that via a temporary
// membership), then write it under the freshly created team. Split so the
// caller can create the new team doc in between (writeClonedContent needs
// hasAccess to the destination, which only exists once that doc and the
// caller's membership on it are in place).
export async function readTeamForClone(teamId) {
  const [teamSnap, trainingsSnap, eventsSnap, communitySnap] = await Promise.all([
    getDoc(doc(db, 'teams', teamId)),
    getDocs(collection(db, 'teams', teamId, 'trainings')),
    getDocs(collection(db, 'teams', teamId, 'events')),
    getDoc(doc(db, 'teams', teamId, 'settings', 'community')),
  ])
  return {
    team: teamSnap.data() || {},
    trainings: trainingsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    events: eventsSnap.docs.map((d) => d.data()),
    communitySettings: communitySnap.exists() ? communitySnap.data() : null,
  }
}

// Trainings get new document ids (rather than reusing the source's) since
// they're being copied into a different collection; a certification's
// requiredTrainingIds has to follow along, or it would end up pointing at
// training ids that don't exist in the new team. completedStudentIds always
// resets to empty - the new team has none of the source's students.
export async function writeClonedContent(teamId, source) {
  const idMap = new Map(source.trainings.map((t) => [t.id, doc(collection(db, 'teams', teamId, 'trainings')).id]))
  const writes = source.trainings.map((t) => (batch) => {
    const { id, requiredTrainingIds, completedStudentIds: _completedStudentIds, ...rest } = t
    batch.set(doc(db, 'teams', teamId, 'trainings', idMap.get(id)), {
      ...rest,
      completedStudentIds: [],
      ...(requiredTrainingIds && { requiredTrainingIds: requiredTrainingIds.map((rid) => idMap.get(rid)).filter(Boolean) }),
    })
  })
  for (const event of source.events) {
    writes.push((batch) => batch.set(doc(collection(db, 'teams', teamId, 'events')), event))
  }
  await commitAll(writes)
  if (source.communitySettings) await setCommunitySettings(teamId, source.communitySettings)
  await logChange(teamId, 'team', 'create', 'Cloned content from another team')
}

// Wipes a team's trainings, certifications, events, and community-hours
// settings ahead of a destructive clone overriding them (see
// overrideTeamWithClone in AuthContext) - students and the team doc itself
// (its number, name, codes, accent) are untouched. Community settings reset
// to empty rather than being left as whatever the destination had, so a
// source with none of its own doesn't leave the old ones behind.
export async function clearTeamContent(teamId) {
  const [trainingsSnap, eventsSnap] = await Promise.all([
    getDocs(collection(db, 'teams', teamId, 'trainings')),
    getDocs(collection(db, 'teams', teamId, 'events')),
  ])
  const writes = [
    ...trainingsSnap.docs.map((d) => (batch) => batch.delete(d.ref)),
    ...eventsSnap.docs.map((d) => (batch) => batch.delete(d.ref)),
  ]
  await commitAll(writes)
  await setCommunitySettings(teamId, { hoursTarget: 0, types: [] })
  await logChange(teamId, 'team', 'delete', 'Cleared trainings, certifications, and events ahead of a clone overwrite')
}
