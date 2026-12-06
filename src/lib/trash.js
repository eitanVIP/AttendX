import { collection, doc, getDoc, getDocFromCache, setDoc } from 'firebase/firestore'
import { auth, db } from '../firebase'

export { TRASH_COLLECTIONS, TRASH_DAYS, restoredData } from './trashRules'

// The stored document, as it is in Firestore (not the normalised copy a page
// shows, which carries derived fields that must not be written back on a
// restore). Every page that deletes something is listening to that collection,
// so the document is almost always in the device's cache already: reading it
// from there is instant, costs no read and works with no signal. Only when it
// isn't there does this ask the server.
async function readStored(ref) {
  try {
    const cached = await getDocFromCache(ref)
    if (cached.exists()) return cached.data()
  } catch {
    // not in the cache - fall through to the server
  }
  const snap = await getDoc(ref)
  return snap.exists() ? snap.data() : null
}

// The trash entry for the document at `ref`, and where it will be saved; null
// when the document no longer exists.
export async function trashEntryFor(teamId, kind, ref, label) {
  const data = await readStored(ref)
  if (!data) return null
  const saved = doc(collection(db, 'teams', teamId, 'trash'))
  const entry = {
    kind,
    label,
    originalId: ref.id,
    data,
    deletedAt: new Date().toISOString(),
    deletedBy: auth.currentUser?.email || '',
  }
  return { ref: saved, entry: { id: saved.id, ...entry }, stored: entry }
}

// Saves a copy of the document at `ref` (it must still exist) and returns it
// (what restoreFromTrash takes). Called before the delete, so a failure here
// stops the delete instead of losing the data.
// `settle` wraps the write (see settleSoon in offlineWrites.js) for screens that must also work with no signal.
export async function saveToTrash(teamId, kind, ref, label, { settle = (write) => write } = {}) {
  const copy = await trashEntryFor(teamId, kind, ref, label)
  if (!copy) return null
  await settle(setDoc(copy.ref, copy.stored))
  return copy.entry
}
