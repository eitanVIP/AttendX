import { collection, doc, setDoc } from 'firebase/firestore'
import { db } from '../../firebase'
import { emptyMatch } from '../matches'
import { settleSoon } from '../offlineWrites'
import { commitAll, logChange, logEntry } from './core'
import { trashAndDelete, trashAndDeleteMany } from './trash'

// Returns the new match's id so the panel can keep editing it after the first save.
// The match and checklist writes below use settleSoon: they have to work with
// no signal too (in the stadium). The change is kept on the device at once and
// goes up by itself when there is a connection.
export async function addMatch(teamId, match) {
  const ref = doc(collection(db, 'teams', teamId, 'matches'))
  await Promise.all([
    settleSoon(setDoc(ref, { ...match, createdAt: new Date().toISOString() })),
    settleSoon(logChange(teamId, 'match', 'create', `Added match "${match.label || match.date}"`)),
  ])
  return ref.id
}

export function updateMatch(teamId, matchId, match, summary = null) {
  return Promise.all([
    settleSoon(setDoc(doc(db, 'teams', teamId, 'matches', matchId), match, { merge: true })),
    settleSoon(logChange(teamId, 'match', 'update', summary || `Updated match "${match.label || matchId}"`)),
  ])
}

// Takes the whole match so the log (and Recently deleted) can name it.
export function deleteMatch(teamId, match) {
  const ref = doc(db, 'teams', teamId, 'matches', match.id)
  return trashAndDelete(teamId, 'match', ref, `${match.label || match.date}`, `Deleted match "${match.label || match.date}"`)
}

// Several matches at once (the bulk delete on the Competition page): one batch
// and one log line instead of a read, a copy, a delete and a log entry each.
// `scopeName` says which ones in the log ("Qualifications", an event...).
// Returns the trash entries, for undo with restoreManyFromTrash.
export function deleteMatches(teamId, matches, scopeName = '') {
  const items = matches.map((match) => ({ ref: doc(db, 'teams', teamId, 'matches', match.id), label: `${match.label || match.date}` }))
  return trashAndDeleteMany(teamId, 'match', items, `Deleted ${matches.length} matches${scopeName ? ` of ${scopeName}` : ''}`)
}

// Writes what an import from The Blue Alliance planned (see planTbaImport in
// lib/tba.js): new matches are added, changed ones get only the fields TBA
// owns - our checks, battery, approval and notes are left as they are.
export async function importTbaMatches(teamId, plan, eventName) {
  const adds = plan.filter((row) => row.status === 'new')
  const updates = plan.filter((row) => row.status === 'update')
  const now = new Date().toISOString()
  await commitAll([
    ...adds.map((row) => (batch) =>
      batch.set(doc(collection(db, 'teams', teamId, 'matches')), { ...emptyMatch('', ''), ...row.match, result: row.match.result || { red: '', blue: '' }, createdAt: now })
    ),
    ...updates.map((row) => (batch) => batch.set(doc(db, 'teams', teamId, 'matches', row.id), row.changes, { merge: true })),
    (batch) =>
      batch.set(
        doc(collection(db, 'teams', teamId, 'log')),
        logEntry('match', 'create', `Imported ${adds.length} new and updated ${updates.length} matches from The Blue Alliance (${eventName})`)
      ),
  ])
  return { added: adds.length, updated: updates.length }
}

// Saves the team's Blue Alliance read key (an empty one removes it). The log
// says it changed, never what it is.
export function setTbaKey(teamId, key) {
  return Promise.all([
    setDoc(doc(db, 'teams', teamId, 'private', 'tba'), { key }),
    logChange(teamId, 'match', 'update', key ? 'Saved the Blue Alliance key' : 'Removed the Blue Alliance key'),
  ])
}

export function setMatchChecklists(teamId, templates) {
  return Promise.all([
    settleSoon(setDoc(doc(db, 'teams', teamId, 'settings', 'matchChecklists'), templates)),
    settleSoon(logChange(teamId, 'match', 'update', 'Updated the match checklists')),
  ])
}

// See lib/trash.js: a deleted student, meeting or task is kept here for a month.
