import { addDoc, collection, getDoc } from 'firebase/firestore'
import { auth, db } from '../firebase'

export { TRASH_COLLECTIONS, TRASH_DAYS, restoredData } from './trashRules'

// Saves a copy of the document at `ref` (it must still exist) and returns it
// (what restoreFromTrash takes). Called before the delete, so a failure here
// stops the delete instead of losing the data.
export async function saveToTrash(teamId, kind, ref, label) {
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
  const saved = await addDoc(collection(db, 'teams', teamId, 'trash'), entry)
  return { id: saved.id, ...entry }
}
