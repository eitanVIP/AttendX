import { collection, doc, getDoc, setDoc } from 'firebase/firestore'
import { auth, db } from '../firebase'

export { TRASH_COLLECTIONS, TRASH_DAYS, restoredData } from './trashRules'

// Saves a copy of the document at `ref` (it must still exist) and returns it
// (what restoreFromTrash takes). Called before the delete, so a failure here
// stops the delete instead of losing the data.
// `settle` wraps the write (see settleSoon in offlineWrites.js) for screens that must also work with no signal.
export async function saveToTrash(teamId, kind, ref, label, { settle = (write) => write } = {}) {
  const snap = await getDoc(ref)
  if (!snap.exists()) return null
  const entry = {
    kind,
    label,
    originalId: ref.id,
    data: snap.data(),
    deletedAt: new Date().toISOString(),
    deletedBy: auth.currentUser?.email || '',
  }
  const saved = doc(collection(db, 'teams', teamId, 'trash'))
  await settle(setDoc(saved, entry))
  return { id: saved.id, ...entry }
}
