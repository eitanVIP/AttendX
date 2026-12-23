// Comparing two copies of a team, and writing one to the NEW site.
import { DocumentReference, doc, getDoc, setDoc, updateDoc, writeBatch } from 'firebase/firestore'

const BATCH = 100

// A text form that is equal exactly when two documents hold the same data,
// whatever order their fields are in.
export function fingerprint(value) {
  if (value === null || typeof value !== 'object') return typeof value === 'number' ? `n:${Object.is(value, -0) ? '-0' : value}` : JSON.stringify(value) ?? 'undefined'
  if (Array.isArray(value)) return `[${value.map(fingerprint).join(',')}]`
  if (Object.getPrototypeOf(value) !== Object.prototype) return `${value.constructor.name}:${JSON.stringify(value)}`
  return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${fingerprint(value[k])}`).join(',')}}`
}

export function compareTeams(from, to) {
  const missing = []
  const different = []
  for (const [path, data] of from) {
    if (!to.has(path)) missing.push(path)
    else if (fingerprint(data) !== fingerprint(to.get(path))) different.push(path)
  }
  return { missing, different, extra: [...to.keys()].filter((path) => !from.has(path)) }
}

// A link to a document of the old site would still point there after copying.
export function findReferences(docs) {
  const has = (v) => v instanceof DocumentReference || (v && typeof v === 'object' && Object.values(Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype ? v : {}).some(has))
  return [...docs].filter(([, data]) => has(data)).map(([path]) => path)
}

// Makes sure this account is an admin of the team on the new site, creating the
// team there first if needed. Goes through the normal rules, like the app does.
export async function joinNewTeam(db, user, teamId, teamData) {
  const profileRef = doc(db, 'users', user.uid)
  if (!(await getDoc(profileRef)).exists()) await setDoc(profileRef, { email: user.email })
  const membershipRef = doc(db, 'users', user.uid, 'memberships', teamId)
  if ((await getDoc(membershipRef)).exists()) return 'member'
  try {
    await setDoc(membershipRef, { code: teamData.code })
    return 'joined'
  } catch (err) {
    if (err.code !== 'permission-denied') throw err
  }
  // Either there's no such team yet, or it has another code. Creating is refused
  // by the rules when the team exists, so this can't take over someone's team.
  try {
    await setDoc(doc(db, 'teams', teamId), teamData)
  } catch (err) {
    if (err.code !== 'permission-denied') throw err
    throw new Error(`Team ${teamId} could not be created on the new site: it already exists there with a different admin code, or a team code is shorter than 4 characters.`, { cause: err })
  }
  await setDoc(membershipRef, { code: teamData.code })
  return 'created'
}

// Writes only what is missing or different, so running it again is cheap.
export async function writeTeam(db, docs, paths, onProgress = () => {}) {
  for (let i = 0; i < paths.length; i += BATCH) {
    const batch = writeBatch(db)
    for (const path of paths.slice(i, i + BATCH)) batch.set(doc(db, path), docs.get(path))
    await batch.commit()
    onProgress(Math.min(i + BATCH, paths.length), paths.length)
  }
}

export async function removeExtras(db, paths) {
  for (let i = 0; i < paths.length; i += BATCH) {
    const batch = writeBatch(db)
    for (const path of paths.slice(i, i + BATCH)) batch.delete(doc(db, path))
    await batch.commit()
  }
}

export function openTeam(db, user, teamId) {
  return updateDoc(doc(db, 'users', user.uid), { activeTeamId: teamId })
}
