import { addDoc, collection, doc, getDocs, query, where, writeBatch } from 'firebase/firestore'
import { auth, db } from '../../firebase'
import { isoDaysAgo } from '../calc/dates'

// Every meaningful write below ends with one of these, so Settings' System
// Log page can show a full audit trail (who changed what, when) without
// needing Cloud Functions to intercept writes - the client just logs each
// edit itself, right alongside the edit it's describing. `at` is a plain
// ISO string (not serverTimestamp()) for the same reason the streak
// timestamps are: the log has to read correctly from the same optimistic,
// no-round-trip local cache every other write in this file gets, and a
// server-computed value can't be known until the write round-trips.
export function logEntry(entity, action, summary) {
  const user = auth.currentUser
  return { at: new Date().toISOString(), uid: user?.uid || '', email: user?.email || '', entity, action, summary }
}

export function logChange(teamId, entity, action, summary) {
  return addDoc(collection(db, 'teams', teamId, 'log'), logEntry(entity, action, summary))
}

// Firestore budgets 20 rules exists()/get() calls per batched write,
// counted across the batch's operations, and hasAccess() spends one per
// document. Identical calls are cached and cached calls don't count, and in
// practice 128-document reorder batches did go through (they're what used
// up the write quota on 12 Sep 2026 - the reverts seen that evening were
// the quota, not a rejection), so the budget shouldn't bite. The split is
// kept anyway as a cheap guard, since the docs only promise calls "may" be
// cached. Each `write` is a (batch) => void; the batches are committed
// together, so the local cache still applies them in one step.
const BATCH_LIMIT = 15

export function commitAll(writes) {
  const commits = []
  for (let i = 0; i < writes.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db)
    for (const write of writes.slice(i, i + BATCH_LIMIT)) write(batch)
    commits.push(batch.commit())
  }
  return Promise.all(commits)
}

// Makes `order` equal each row's index in `orderedRows` (see sortByOrder in
// calc.js), writing only the rows whose stored value differs - after the
// first reorder that's just the two rows that swapped. Callers don't await
// this (the local cache re-sorts the table at once), so a rejected write is
// reported here rather than vanishing.
export function reorderDocs(teamId, collectionName, orderedRows) {
  const writes = []
  orderedRows.forEach((row, i) => {
    if (row.order === i) return
    writes.push((batch) => batch.update(doc(db, 'teams', teamId, collectionName, row.id), { order: i }))
  })
  if (writes.length) {
    writes.push((batch) => batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry(collectionName, 'update', `Reordered ${collectionName}`)))
  }
  return commitAll(writes).catch((err) => {
    alert(`Couldn't save the new order: ${err.message}`)
    throw err
  })
}

// Deletes every document in teams/{teamId}/{collectionName} whose `field`
// (an ISO date string) is older than `days` days, in batches. There is no
// Cloud Function on the free plan to do this on a schedule, so each list does
// it when an admin opens it.
export async function purgeOlderThan(teamId, collectionName, field, days) {
  const snap = await getDocs(query(collection(db, 'teams', teamId, collectionName), where(field, '<', isoDaysAgo(days))))
  if (snap.empty) return
  await commitAll(snap.docs.map((d) => (batch) => batch.delete(d.ref)))
}
