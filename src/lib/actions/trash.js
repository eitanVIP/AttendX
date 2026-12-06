import { collection, deleteDoc, doc } from 'firebase/firestore'
import { db } from '../../firebase'
import { TRASH_COLLECTIONS, TRASH_DAYS, restoredData, trashEntryFor } from '../trash'
import { settleSoon } from '../offlineWrites'
import { commitAll, logEntry, purgeOlderThan } from './core'

// --- Recently deleted ----------------------------------------------------
// See lib/trash.js: a deleted student, meeting, task or match is kept here for a month.

const logWrite = (teamId, entity, action, summary) => (batch) =>
  batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry(entity, action, summary))

// Copies each document into Recently deleted and deletes it, with one log
// line for the lot - all in one go (see commitAll) rather than a read, a copy,
// a delete and a log entry per item. `items` are [{ ref, label }];
// `summary` is the log line. Returns the trash entries (what restoreFromTrash
// takes), leaving out any document that was already gone. Goes through
// settleSoon, so it also works with no signal.
export async function trashAndDeleteMany(teamId, kind, items, summary) {
  const copies = (await Promise.all(items.map(({ ref, label }) => trashEntryFor(teamId, kind, ref, label).then((copy) => copy && { ...copy, original: ref })))).filter(Boolean)
  if (copies.length === 0) return []
  await settleSoon(
    commitAll([
      ...copies.flatMap((copy) => [(batch) => batch.set(copy.ref, copy.stored), (batch) => batch.delete(copy.original)]),
      logWrite(teamId, kind, 'delete', summary),
    ])
  )
  return copies.map((copy) => copy.entry)
}

// One item: the entry, or null when it was already gone.
export async function trashAndDelete(teamId, kind, ref, label, summary) {
  const [entry] = await trashAndDeleteMany(teamId, kind, [{ ref, label }], summary)
  return entry || null
}

// Puts the items back exactly as they were (same ids, so everything that
// points at them - attendance, assignments - connects again) and removes them
// from the list, in one go with one log line.
export function restoreManyFromTrash(teamId, entries) {
  if (entries.length === 0) return Promise.resolve()
  for (const entry of entries) if (!TRASH_COLLECTIONS[entry.kind]) throw new Error(`Unknown kind: ${entry.kind}`)
  const summary =
    entries.length === 1
      ? `Restored ${entries[0].kind} "${entries[0].label}" from Recently deleted`
      : `Restored ${entries.length} items from Recently deleted`
  return settleSoon(
    commitAll([
      ...entries.flatMap((entry) => [
        (batch) => batch.set(doc(db, 'teams', teamId, TRASH_COLLECTIONS[entry.kind], entry.originalId), restoredData(entry.kind, entry.data)),
        (batch) => batch.delete(doc(db, 'teams', teamId, 'trash', entry.id)),
      ]),
      logWrite(teamId, entries[0].kind, 'create', summary),
    ])
  )
}

export function restoreFromTrash(teamId, entry) {
  return restoreManyFromTrash(teamId, [entry])
}

export function deleteForever(teamId, entry) {
  return deleteDoc(doc(db, 'teams', teamId, 'trash', entry.id))
}

// Clears copies older than TRASH_DAYS; run when the list is opened (there is
// no server to do it on a schedule).
export function purgeOldTrash(teamId) {
  return purgeOlderThan(teamId, 'trash', 'deletedAt', TRASH_DAYS)
}
