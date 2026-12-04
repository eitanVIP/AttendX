import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  FieldPath,
  getDoc,
  getDocs,
  increment,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { auth, db } from '../firebase'
import {
  DEFAULT_STREAK_RESET_DAYS,
  effectiveStreak,
  findStreakContribution,
  normalizeStudent,
  purchasedUnits,
  remapStudentDivisions,
  streakAfterRemoving,
  streakContributionsField,
  todayISO,
  trainingCompletionCascade,
} from './calc'
import { DEFAULT_CURRENCY_RATES } from './currency'
import { sessionTitle } from './sessionTitle'
import { TRASH_COLLECTIONS, TRASH_DAYS, restoredData, saveToTrash } from './trash'
import { emptyMatch } from './matches'
import { settleSoon } from './offlineWrites'
import { deleteCalendarEvent, ensureGoogleCalendarToken, upsertCalendarEvent } from './googleCalendar'
import { EMPTY_TASK, addTaskComment, decideTaskRequest as writeTaskRequestDecision, describeChange, historyUnion, moveTask, removeTask, saveTaskStatuses, spawnNextOccurrence, writeTask } from './tasks'

// --- System log ---------------------------------------------------------
// Every meaningful write below ends with one of these, so Settings' System
// Log page can show a full audit trail (who changed what, when) without
// needing Cloud Functions to intercept writes - the client just logs each
// edit itself, right alongside the edit it's describing. `at` is a plain
// ISO string (not serverTimestamp()) for the same reason the streak
// timestamps are: the log has to read correctly from the same optimistic,
// no-round-trip local cache every other write in this file gets, and a
// server-computed value can't be known until the write round-trips.
function logEntry(entity, action, summary) {
  const user = auth.currentUser
  return { at: new Date().toISOString(), uid: user?.uid || '', email: user?.email || '', entity, action, summary }
}

// --- Google Calendar -----------------------------------------------------
// Keeps a Firestore doc's linked Google Calendar event (see
// upsertCalendarEvent/deleteCalendarEvent in googleCalendar.js) in step
// with whatever its own due date just became - creates one the first time
// a date is set, updates it in place while the date keeps changing, and
// removes it if the date is cleared. A no-op whenever nobody's connected
// Google Calendar in this session (see ensureGoogleCalendarToken) - and
// never throws even when it does run, since a slow or failed Calendar API
// call must never block or break the real Firestore save every caller
// below already made before this runs. `ref` is the doc to write
// googleCalendarEventId back onto once an event is created or replaced.
// Resolves true unless the Calendar call actually failed (so the bulk sync
// can count failures).
async function syncDocCalendarEvent(ref, { title, date, endDate, description, previousEventId }) {
  if (!(await ensureGoogleCalendarToken())) return true
  try {
    if (date) {
      const id = await upsertCalendarEvent({ eventId: previousEventId, title, date, endDate, description })
      if (id && id !== previousEventId) await updateDoc(ref, { googleCalendarEventId: id })
    } else if (previousEventId) {
      await deleteCalendarEvent(previousEventId)
      await updateDoc(ref, { googleCalendarEventId: deleteField() })
    }
    return true
  } catch (e) {
    console.error('Google Calendar sync failed', e)
    return false
  }
}

function logChange(teamId, entity, action, summary) {
  return addDoc(collection(db, 'teams', teamId, 'log'), logEntry(entity, action, summary))
}

// Clears every log entry older than `retentionDays` - there's no Cloud
// Function on this free plan to run this on a schedule, so it's triggered
// instead the one place an admin is actually looking at the log: when the
// System Log page itself mounts (see SystemLog.jsx).
export async function purgeOldLogEntries(teamId, retentionDays) {
  const cutoff = new Date(Date.now() - retentionDays * 86400000).toISOString()
  const snap = await getDocs(query(collection(db, 'teams', teamId, 'log'), where('at', '<', cutoff)))
  if (snap.empty) return
  await commitAll(snap.docs.map((d) => (batch) => batch.delete(d.ref)))
}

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

function productSettingsMirror(changes) {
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

// Saving the category list has to reach every product referencing a
// renamed or removed category, same spirit as updateTeamStructure below for
// divisions/students. `renames` only needs actual renames (old name -> new
// name, for rows that survived under a different name) - a product whose
// category isn't in the new list AND isn't a rename's old name simply had
// that category removed outright, so it's cleared rather than looked up.
// (Category budgets aren't stored any more - the dashboard derives them from
// Orders, see ordersBudgetByCategory in calc.js.)
//
// `subcategories` ({ categoryName: [subcategoryName, ...] }, keyed by the
// new category names) gets the same treatment one level down:
// `subcategoryRenames` is { newCategoryName: { oldSub: newSub } }, and a
// product whose subcategory is neither still listed under its (possibly
// renamed) category nor a rename's old name has it cleared - the product
// stays in its category, it just isn't narrowed any further.
export async function updateCategories(teamId, categories, renames, subcategories = {}, subcategoryRenames = {}) {
  const snap = await getDocs(collection(db, 'teams', teamId, 'products'))
  const writes = [
    (batch) => batch.update(doc(db, 'teams', teamId), { categories, subcategories }),
    (batch) => batch.set(doc(db, 'teams', teamId, 'settings', 'products'), { categories, subcategories }, { merge: true }),
    (batch) => batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('category', 'update', 'Updated product categories')),
  ]
  for (const d of snap.docs) {
    const current = d.data().category || ''
    const currentSub = d.data().subcategory || ''
    if (!current) {
      if (currentSub) writes.push((batch) => batch.update(d.ref, { subcategory: '' }))
      continue
    }
    const next = categories.includes(current) ? current : renames[current] || ''
    const subs = (next && subcategories[next]) || []
    const nextSub = !currentSub || subs.includes(currentSub) ? currentSub : subcategoryRenames[next]?.[currentSub] || ''
    if (next === current && nextSub === currentSub) continue
    writes.push((batch) => batch.update(d.ref, { category: next, subcategory: nextSub }))
  }
  await commitAll(writes)
}

// Saving a product type has to reach every product already using it
// whenever the type's own name or one of its field names changes -
// otherwise a rename orphans every product still keyed to the old name:
// `rename` (the type itself, { from, to } or null) breaks the
// customData.type match so ProductForm can't find `selectedType` for it
// any more, and an unmigrated field rename leaves a product's value sitting
// under a key the type's own field list no longer has, so it just stops
// showing up. `typeName` is the name products currently reference (the
// type's name BEFORE this save, so it still matches what's stored even
// when the type itself is also being renamed in the same edit);
// `fieldRenames` is { oldFieldName: newFieldName } for fields renamed in
// place. Both are looked up against one shared snapshot so a type rename
// and its field renames land in the same write per product. Deleting a
// type, or a field, still leaves affected products' stored values alone on
// purpose (see the comment on ProductTypesSection) - only an actual rename
// gets migrated.
export async function updateProductTypes(teamId, productTypes, { typeName = null, rename = null, fieldRenames = {} } = {}) {
  const writes = [
    (batch) => batch.update(doc(db, 'teams', teamId), { productTypes }),
    (batch) => batch.set(doc(db, 'teams', teamId, 'settings', 'products'), { productTypes }, { merge: true }),
    (batch) => batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('productType', 'update', 'Updated product types')),
  ]
  const fieldEntries = Object.entries(fieldRenames)
  if (rename || fieldEntries.length > 0) {
    const snap = await getDocs(collection(db, 'teams', teamId, 'products'))
    for (const d of snap.docs) {
      const customData = d.data().customData || {}
      if (customData.type !== typeName) continue
      // A whole-map replace, not dotted `customData.<field>` paths - a
      // field name is free-form (see isValidFieldName) and could itself
      // contain a dot, which Firestore's dotted-path update would parse as
      // a nested field instead of the literal key.
      const nextCustomData = { ...customData }
      for (const [from, to] of fieldEntries) {
        if (from in nextCustomData) {
          nextCustomData[to] = nextCustomData[from]
          delete nextCustomData[from]
        }
      }
      if (rename) nextCustomData.type = rename.to
      writes.push((batch) => batch.update(d.ref, { customData: nextCustomData }))
    }
  }
  await commitAll(writes)
}

// One-time cleanup for a team whose "Consumable" flag used to live on the
// category (team.consumableCategories, since replaced by a per-product
// checkbox in ProductForm - see isConsumableProduct in calc.js): flags
// every product whose OWN category was in that list, then clears the list
// itself so this only ever needs to run once. Shown as a button in
// Settings' CategoriesSection only while team.consumableCategories still
// has something in it.
export async function migrateConsumableCategoriesToProducts(teamId, products, consumableCategories) {
  const writes = products
    .filter((p) => consumableCategories.includes(p.category) && !p.consumable)
    .map((p) => (batch) => batch.update(doc(db, 'teams', teamId, 'products', p.id), { consumable: true }))
  writes.push((batch) => batch.update(doc(db, 'teams', teamId), { consumableCategories: deleteField() }))
  writes.push((batch) =>
    batch.set(
      doc(collection(db, 'teams', teamId, 'log')),
      logEntry('category', 'update', `Migrated ${writes.length - 1} product${writes.length - 1 === 1 ? '' : 's'} to the per-product Consumable flag`)
    )
  )
  await commitAll(writes)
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

// Saving the division structure has to reach every student that references
// a renamed or removed division/subdivision alongside the team doc, so no
// reader is left with a roster pointing at names the team no longer has.
// Students are re-read here rather than taken from the caller because
// useStudents already hides stale references (see firestore-hooks), and
// the fix has to be computed against what's actually stored.
export async function updateTeamStructure(teamId, changes, renames) {
  const structure = { divisions: changes.divisions, subdivisionsByDivision: changes.subdivisionsByDivision }
  const snap = await getDocs(collection(db, 'teams', teamId, 'students'))
  const mirror = productSettingsMirror(changes)
  const writes = [
    (batch) => batch.update(doc(db, 'teams', teamId), changes),
    (batch) => batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('team', 'update', 'Updated team settings and divisions')),
  ]
  if (Object.keys(mirror).length) {
    writes.push((batch) => batch.set(doc(db, 'teams', teamId, 'settings', 'products'), mirror, { merge: true }))
  }
  for (const d of snap.docs) {
    const fixed = remapStudentDivisions(normalizeStudent(d.data()), structure, renames)
    if (fixed) writes.push((batch) => batch.update(d.ref, { ...fixed, division: deleteField(), subdivision: deleteField() }))
  }
  await commitAll(writes)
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

// Community-hours settings (target hours + the list of community types
// admins define) live in their own doc rather than on the main team doc, so
// firestore.rules can let verified students read just this - not the admin
// codes and other settings that live on teams/{teamId} itself.
export function setCommunitySettings(teamId, changes) {
  return Promise.all([
    setDoc(doc(db, 'teams', teamId, 'settings', 'community'), changes, { merge: true }),
    logChange(teamId, 'communitySettings', 'update', 'Updated community-hours settings'),
  ])
}

// Takes the whole log entry (not just its id) purely so the audit trail can
// say what was deleted - the caller (StudentProfile.jsx) already has it in
// hand from the table row, so this costs no extra read.
export function deleteCommunityLog(teamId, log) {
  return Promise.all([
    deleteDoc(doc(db, 'teams', teamId, 'communityLogs', log.id)),
    logChange(teamId, 'communityLog', 'delete', `Deleted a community-hours entry (${log.hours}h, ${log.type}, ${log.date})`),
  ])
}

export async function addEvent(teamId, event) {
  const ref = await addDoc(collection(db, 'teams', teamId, 'events'), event)
  await Promise.all([
    logChange(teamId, 'event', 'create', `Added event "${event.name}" (${event.date})`),
    syncDocCalendarEvent(ref, { title: event.name, date: event.date }),
  ])
  return ref
}

// `previous` (the event as it was before this edit) is what lets a date
// change follow its already-linked Google Calendar event instead of
// creating a second one - Settings.jsx passes the row it's editing, same
// as deleteEvent below already takes the whole event rather than an id.
export function updateEvent(teamId, eventId, changes, previous) {
  const ref = doc(db, 'teams', teamId, 'events', eventId)
  return Promise.all([
    updateDoc(ref, changes),
    logChange(teamId, 'event', 'update', `Updated event "${changes.name || eventId}"`),
    syncDocCalendarEvent(ref, {
      title: changes.name ?? previous?.name,
      date: 'date' in changes ? changes.date : previous?.date,
      previousEventId: previous?.googleCalendarEventId,
    }),
  ])
}

// Takes the whole event (not just its id) - Settings.jsx already has it at
// the call site, so the log can name it without an extra read, and its
// linked Google Calendar event (if any) can be cleaned up right alongside.
export function deleteEvent(teamId, event) {
  return Promise.all([
    deleteDoc(doc(db, 'teams', teamId, 'events', event.id)),
    logChange(teamId, 'event', 'delete', `Deleted event "${event.name}"`),
    deleteCalendarEvent(event.googleCalendarEventId),
  ])
}

export function addStudent(teamId, student) {
  return Promise.all([
    addDoc(collection(db, 'teams', teamId, 'students'), { ...student, order: Date.now() }),
    logChange(teamId, 'student', 'create', `Added student "${student.fullName}"`),
  ])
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

export function updateStudent(teamId, studentId, changes) {
  return Promise.all([
    updateDoc(doc(db, 'teams', teamId, 'students', studentId), {
      ...changes,
      // Clears the pre-multi-division fields off docs that still carry them
      // (see normalizeStudent in calc.js); a no-op on docs that don't.
      division: deleteField(),
      subdivision: deleteField(),
    }),
    logChange(teamId, 'student', 'update', `Updated student "${changes.fullName || studentId}"`),
  ])
}

// Takes the whole student (not just its id) - every call site already has
// it in hand from the row it's deleting, so the log can name it without an
// extra read.
export async function deleteStudent(teamId, student) {
  const ref = doc(db, 'teams', teamId, 'students', student.id)
  const entry = await saveToTrash(teamId, 'student', ref, student.fullName)
  await Promise.all([
    deleteDoc(ref),
    logChange(teamId, 'student', 'delete', `Deleted student "${student.fullName}"`),
  ])
  return entry
}

// Sub-trainings (training.parentTrainingId) never get their own calendar
// event - they're a detail view under their parent's own row, not a
// deadline of their own the team needs a reminder for (see
// isCountableTraining in calc.js for the same exclusion elsewhere).
export async function addTraining(teamId, training) {
  const ref = await addDoc(collection(db, 'teams', teamId, 'trainings'), {
    completedStudentIds: [],
    ...training,
    order: Date.now(),
  })
  const kind = training.category === 'professional' ? 'certification' : 'training'
  await Promise.all([
    logChange(teamId, 'training', 'create', `Added ${kind} "${training.name}"`),
    training.parentTrainingId
      ? null
      : syncDocCalendarEvent(ref, { title: `${kind === 'certification' ? 'Certification' : 'Training'} due: ${training.name}`, date: training.targetDate }),
  ])
  return ref
}

// `previous` (the training as it was before this edit) is what lets a date
// change follow its already-linked Google Calendar event, same as
// updateEvent above - Certifications.jsx/Trainings.jsx both already have
// the row they're editing at the call site.
export function updateTraining(teamId, trainingId, changes, previous) {
  const ref = doc(db, 'teams', teamId, 'trainings', trainingId)
  const kind = (changes.category ?? previous?.category) === 'professional' ? 'Certification' : 'Training'
  return Promise.all([
    updateDoc(ref, changes),
    logChange(teamId, 'training', 'update', `Updated training "${changes.name || trainingId}"`),
    previous?.parentTrainingId
      ? null
      : syncDocCalendarEvent(ref, {
          title: `${kind} due: ${changes.name ?? previous?.name}`,
          date: 'targetDate' in changes ? changes.targetDate : previous?.targetDate,
          previousEventId: previous?.googleCalendarEventId,
        }),
  ])
}

// Catches up every event/training/certification that already has a due
// date onto the now-connected Google Calendar - the "Add every existing
// date" button in Settings, for turning the feature on after some dates
// already exist, or for anything created while nobody happened to be
// connected (see syncDocCalendarEvent above for why that can happen with
// a client-side-only connection). Safe to run again later too: an item
// that already has a googleCalendarEventId gets that same event updated
// in place rather than a duplicate. Skips sub-trainings, same as every
// other write above.
// One at a time, not all at once: Google rate-limits calendar writes per
// second, and a burst of dozens of parallel requests is what tripped it.
// Returns how many were synced and how many failed.
export async function syncAllDatesToCalendar(teamId, { events, trainings }) {
  const jobs = [
    ...events
      .filter((e) => e.date)
      .map((e) => [
        doc(db, 'teams', teamId, 'events', e.id),
        { title: e.name, date: e.date, previousEventId: e.googleCalendarEventId },
      ]),
    ...trainings
      .filter((t) => t.targetDate && !t.parentTrainingId)
      .map((t) => [
        doc(db, 'teams', teamId, 'trainings', t.id),
        {
          title: `${t.category === 'professional' ? 'Certification' : 'Training'} due: ${t.name}`,
          date: t.targetDate,
          previousEventId: t.googleCalendarEventId,
        },
      ]),
  ]
  let failed = 0
  for (const [ref, args] of jobs) {
    if (!(await syncDocCalendarEvent(ref, args))) failed += 1
  }
  return { synced: jobs.length - failed, failed }
}

// Takes the whole training (not an id) for two reasons: the log can name it
// without an extra read, and every student's streak has to be checked for a
// contribution pointing at it - deleting a training a student was credited
// for reverts their streak by exactly that one completion (see
// streakAfterRemoving in calc.js), same as unchecking it would (see
// setTrainingCompletion below), just applied to everyone who had it at
// once. Reads the whole roster because there's no query for "students whose
// streakContributions array contains an entry with this trainingId" -
// arrays of objects can't be queried that specifically - so this is the
// same full-roster-scan pattern updateTeamStructure already uses to fix up
// students on a structural change.
//
// `subTrainings` (a training's own children, if it has any - the caller
// already has the full collection live from useTrainings) fall with their
// parent rather than being left behind as orphans nothing can reach any
// more. None of them need their own streak-contribution check: a
// sub-training's own completion never earns credit directly (see
// trainingCompletionCascade in calc.js), only `training`'s own id can
// appear in a contribution, whether or not it has sub-trainings.
export async function deleteTraining(teamId, training, subTrainings = []) {
  const studentsSnap = await getDocs(collection(db, 'teams', teamId, 'students'))
  const writes = [(batch) => batch.delete(doc(db, 'teams', teamId, 'trainings', training.id))]
  for (const sub of subTrainings) {
    writes.push((batch) => batch.delete(doc(db, 'teams', teamId, 'trainings', sub.id)))
  }
  for (const d of studentsSnap.docs) {
    const student = { id: d.id, ...d.data() }
    const contribution = findStreakContribution(
      student.streakContributions,
      (c) => c.type === 'training' && c.trainingId === training.id
    )
    if (!contribution) continue
    const { streak, lastAt } = streakAfterRemoving(student.streakContributions, contribution)
    writes.push((batch) =>
      batch.update(d.ref, {
        streakContributions: arrayRemove(contribution),
        trainingStreak: streak,
        trainingStreakUpdatedAt: lastAt || deleteField(),
      })
    )
  }
  // Certifications that required this training (or its sub-trainings) stop
  // listing it, so a cert is never left waiting on something that's gone.
  for (const gone of [training, ...subTrainings]) {
    const certs = await getDocs(query(collection(db, 'teams', teamId, 'trainings'), where('requiredTrainingIds', 'array-contains', gone.id)))
    for (const c of certs.docs) writes.push((batch) => batch.update(c.ref, { requiredTrainingIds: arrayRemove(gone.id) }))
  }
  const kind = training.category === 'professional' ? 'certification' : training.parentTrainingId ? 'sub-training' : 'training'
  const withSubs = subTrainings.length > 0 ? ` and its ${subTrainings.length} sub-training${subTrainings.length === 1 ? '' : 's'}` : ''
  writes.push((batch) =>
    batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('training', 'delete', `Deleted ${kind} "${training.name}"${withSubs}`))
  )
  // Sub-trainings never have their own calendar event (see addTraining) -
  // only `training`'s own id needs cleaning up here even when it's
  // bringing subTrainings down with it.
  await Promise.all([commitAll(writes), deleteCalendarEvent(training.googleCalendarEventId)])
}

// Checking a training off also advances the student's training streak (see
// effectiveStreak in calc.js) and records which training earned it (see
// DEFAULT_STREAK_CONTRIBUTIONS in calc.js) - that's what lets the streak
// badge on a profile be clicked open into a breakdown of what counted, and
// what lets unchecking (below) or deleting the training (deleteTraining
// above) find exactly the right entry to revert. Takes the whole training
// and student (rather than just ids) since the caller already has both
// live from useTrainings/useStudents - reading them fresh here would mean a
// transaction, and Firestore transactions skip the local-cache optimistic
// echo plain updateDoc gets, which would make the checkbox itself feel
// laggy.
//
// `allTrainings` (every training/sub-training this team has, also already
// in hand from useTrainings) is what lets a sub-training and its parent
// stay in sync - see trainingCompletionCascade in calc.js, which this just
// turns into the actual writes: every training whose completedStudentIds
// changes as a result, and which single one of those (if any - toggling a
// sub-training that doesn't happen to finish or unfinish every sibling
// changes nothing else) is the training whose streak contribution should
// change. Omitting it (or passing just [training]) falls back to the
// pre-sub-trainings behaviour of only ever touching `training` itself.
export function setTrainingCompletion(
  teamId,
  training,
  student,
  completed,
  resetDays = DEFAULT_STREAK_RESET_DAYS,
  allTrainings = [training]
) {
  const { changes, streakTarget } = trainingCompletionCascade(allTrainings, training, student, completed)
  const writes = changes.map(({ training: t, completed: c }) =>
    updateDoc(doc(db, 'teams', teamId, 'trainings', t.id), {
      completedStudentIds: c ? arrayUnion(student.id) : arrayRemove(student.id),
    })
  )
  if (streakTarget?.completed) {
    const { training: earned } = streakTarget
    const contribution = {
      id: crypto.randomUUID(),
      type: 'training',
      trainingId: earned.id,
      trainingName: earned.name,
      at: new Date().toISOString(),
    }
    writes.push(
      updateDoc(doc(db, 'teams', teamId, 'students', student.id), {
        trainingStreak: effectiveStreak(student, resetDays) + 1,
        trainingStreakUpdatedAt: contribution.at,
        streakContributions: arrayUnion(contribution),
      })
    )
    writes.push(logChange(teamId, 'trainingCompletion', 'update', `Marked ${student.fullName} as completing "${earned.name}"`))
  } else if (streakTarget) {
    const { training: reverted } = streakTarget
    // Only reverts the streak if this training is actually still one of
    // this student's contributions - toggling a checkbox that's already in
    // whatever state it's headed to (a stale click, a race between two
    // admins) shouldn't silently eat another streak day it didn't earn.
    const contribution = findStreakContribution(
      student.streakContributions,
      (c) => c.type === 'training' && c.trainingId === reverted.id
    )
    if (contribution) {
      const { streak, lastAt } = streakAfterRemoving(student.streakContributions, contribution)
      writes.push(
        updateDoc(doc(db, 'teams', teamId, 'students', student.id), {
          streakContributions: arrayRemove(contribution),
          trainingStreak: streak,
          trainingStreakUpdatedAt: lastAt || deleteField(),
        })
      )
    }
    writes.push(logChange(teamId, 'trainingCompletion', 'update', `Unmarked ${student.fullName}'s completion of "${reverted.name}"`))
  } else {
    writes.push(
      logChange(
        teamId,
        'trainingCompletion',
        'update',
        `${completed ? 'Marked' : 'Unmarked'} ${student.fullName}${completed ? ' as completing' : "'s completion of"} "${training.name}"`
      )
    )
  }
  return Promise.all(writes)
}

// Admin-only edit to a student's training or community streak - either the
// count itself or the frozen flag (see the streak controls in
// StudentProfileView; attendance has no manual controls at all, since it's
// computed live rather than stored - see attendanceStreak in calc.js).
// Setting the count directly collapses that kind's contributions down to
// just one manual entry recording who set it to what and when (see
// DEFAULT_STREAK_CONTRIBUTIONS in calc.js) - later real completions build
// back up from there, and the breakdown under the streak badge shows the
// override instead of silently keeping old entries an admin just
// overwrote. Setting the count, or unfreezing, both refresh the timestamp
// so the new value isn't immediately wiped out by a stale gap the next
// time it's read. Takes the whole student (not just its id) so the manual
// contribution and the log entry can both name them.
export function updateStudentStreak(teamId, student, kind, changes) {
  const payload = { ...changes }
  const writes = []
  const streakField = `${kind}Streak`
  const frozenField = `${kind}StreakFrozen`
  const updatedAtField = `${kind}StreakUpdatedAt`
  if (streakField in payload) {
    const user = auth.currentUser
    const contribution = {
      id: crypto.randomUUID(),
      type: 'manual',
      value: payload[streakField],
      by: user?.uid || '',
      byEmail: user?.email || '',
      at: new Date().toISOString(),
    }
    payload[streakContributionsField(kind)] = [contribution]
    payload[updatedAtField] = contribution.at
    writes.push(logChange(teamId, 'streak', 'update', `Set ${student.fullName}'s ${kind} streak to ${payload[streakField]}`))
  } else if (payload[frozenField] === false) {
    payload[updatedAtField] = new Date().toISOString()
    writes.push(logChange(teamId, 'streak', 'update', `Unfroze ${student.fullName}'s ${kind} streak`))
  } else if (payload[frozenField] === true) {
    writes.push(logChange(teamId, 'streak', 'update', `Froze ${student.fullName}'s ${kind} streak`))
  }
  writes.push(updateDoc(doc(db, 'teams', teamId, 'students', student.id), payload))
  return Promise.all(writes)
}

export function addSession(teamId, session) {
  return Promise.all([
    addDoc(collection(db, 'teams', teamId, 'sessions'), { ...session, order: Date.now(), attendanceMigrated: true }),
    logChange(teamId, 'session', 'create', `Added session "${sessionTitle(session)}" (${session.date})`),
  ])
}

export function updateSession(teamId, sessionId, changes) {
  return Promise.all([
    updateDoc(doc(db, 'teams', teamId, 'sessions', sessionId), changes),
    logChange(teamId, 'session', 'update', `Updated session "${changes.name || sessionId}"`),
  ])
}

// Records which tasks were done at a meeting: `tasksDone` is a list of
// { id, title } (see lib/sessionTasks.js). It only notes them on the session -
// it never changes the tasks themselves, which keep their own status and
// finish-approval flow on the Tasks tab.
export function setSessionTasks(teamId, session, tasksDone) {
  const what = tasksDone.length === 1 ? '1 task' : `${tasksDone.length} tasks`
  return Promise.all([
    updateDoc(doc(db, 'teams', teamId, 'sessions', session.id), { tasksDone }),
    logChange(teamId, 'session', 'update', tasksDone.length ? `Recorded ${what} done at "${sessionTitle(session)}"` : `Cleared the tasks done at "${sessionTitle(session)}"`),
  ])
}

// Takes the whole session (not just its id) - Sessions.jsx already has it
// at the call site, so the log can name it without an extra read.
export async function deleteSession(teamId, session) {
  const ref = doc(db, 'teams', teamId, 'sessions', session.id)
  const entry = await saveToTrash(teamId, 'session', ref, `${sessionTitle(session)} (${session.date})`)
  await Promise.all([
    deleteDoc(ref),
    logChange(teamId, 'session', 'delete', `Deleted session "${sessionTitle(session)}" (${session.date}) and its attendance`),
  ])
  return entry
}

// Sessions made before attendance moved onto the session doc have no
// `attendanceMigrated` flag. useSessions calls this once per such session:
// it copies the old attendance subcollection docs into the `attendance` map
// and sets the flag. A student already in the map is skipped (a newer mark
// wins), so it is safe to run twice or from two admins at once.
export async function migrateSessionAttendance(teamId, session) {
  const sessionRef = doc(db, 'teams', teamId, 'sessions', session.id)
  const old = await getDocs(collection(sessionRef, 'attendance'))
  const fields = []
  for (const d of old.docs) {
    const { status } = d.data()
    if (status && !(d.id in (session.attendance || {}))) fields.push(new FieldPath('attendance', d.id), status)
  }
  return updateDoc(sessionRef, 'attendanceMigrated', true, ...fields)
}

// Takes the whole session and student (not just ids) purely so the log can
// name both without an extra read - Sessions.jsx already has them live from
// useSessions/useStudents at the one call site.
//
// Attendance is read from the `attendance` map on the session doc (see
// attendanceRecords.js). The old subcollection doc is still written too so a
// rollback to the previous build keeps working.
// shortcut: dual-write, drop the subcollection setDoc/deleteDoc once settled.
export function setAttendance(teamId, session, student, status) {
  const sessionRef = doc(db, 'teams', teamId, 'sessions', session.id)
  return Promise.all([
    updateDoc(sessionRef, new FieldPath('attendance', student.id), status),
    setDoc(doc(sessionRef, 'attendance', student.id), { status, studentId: student.id }),
    logChange(teamId, 'attendance', 'update', `Marked ${student.fullName} ${status} for "${sessionTitle(session)}"`),
  ])
}

// Marks several students with the same status in one go (one write batch and
// one log line), for "everyone who is here" on a phone while a meeting runs.
export async function setAttendanceBulk(teamId, session, students, status) {
  if (students.length === 0) return
  const sessionRef = doc(db, 'teams', teamId, 'sessions', session.id)
  const batch = writeBatch(db)
  const fields = students.flatMap((s) => [new FieldPath('attendance', s.id), status])
  batch.update(sessionRef, ...fields)
  for (const s of students) batch.set(doc(sessionRef, 'attendance', s.id), { status, studentId: s.id })
  await batch.commit()
  await logChange(teamId, 'attendance', 'update', `Marked ${students.length} students ${status} for "${sessionTitle(session)}"`)
}

export function clearAttendance(teamId, session, student) {
  const sessionRef = doc(db, 'teams', teamId, 'sessions', session.id)
  return Promise.all([
    updateDoc(sessionRef, new FieldPath('attendance', student.id), deleteField()),
    deleteDoc(doc(sessionRef, 'attendance', student.id)),
    logChange(teamId, 'attendance', 'update', `Cleared ${student.fullName}'s attendance for "${sessionTitle(session)}"`),
  ])
}

// Shared by Inventory and Orders - see normalizeProduct in calc.js.
export function addProduct(teamId, product) {
  return Promise.all([
    addDoc(collection(db, 'teams', teamId, 'products'), product),
    logChange(teamId, 'product', 'create', `Added product "${product.name}"`),
  ])
}

export function updateProduct(teamId, productId, changes) {
  return Promise.all([
    updateDoc(doc(db, 'teams', teamId, 'products', productId), changes),
    logChange(teamId, 'product', 'update', `Updated product "${changes.name || productId}"`),
  ])
}

// Takes the whole product (not just its id) - Inventory.jsx/Orders.jsx
// already have it at the call site, so the log can name it without an
// extra read.
export function deleteProduct(teamId, product) {
  return Promise.all([
    deleteDoc(doc(db, 'teams', teamId, 'products', product.id)),
    logChange(teamId, 'product', 'delete', `Deleted product "${product.name}"`),
  ])
}

// Bulk add from Import CSV (see parseProductImport in csv.js, which is what
// validates and builds `products` before this is ever called) - batched via
// commitAll so a large import stays within Firestore's per-batch limits the
// same way a big reorder does. Logged as one entry, not one per row.
export function importProducts(teamId, products) {
  const writes = products.map((product) => (batch) => batch.set(doc(collection(db, 'teams', teamId, 'products')), product))
  writes.push((batch) =>
    batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('product', 'create', `Imported ${products.length} products`))
  )
  return commitAll(writes)
}

// Accepting a student's request turns it into a real product - which is all
// "add it to inventory and orders" means, since those two pages are just two
// views of one products collection (see normalizeProduct in calc.js).
// Batched with deleting the request itself so the two can't ever end up
// half-applied (a product created but the request left behind, or vice
// versa).
export function acceptOrderRequest(teamId, request) {
  const { id, requestedBy: _requestedBy, requestedAt: _requestedAt, ...product } = request
  const batch = writeBatch(db)
  batch.set(doc(collection(db, 'teams', teamId, 'products')), product)
  batch.delete(doc(db, 'teams', teamId, 'orderRequests', id))
  batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('orderRequest', 'update', `Accepted ${request.requestedBy}'s request for "${request.name}"`))
  return batch.commit()
}

// The Orders page offers this instead of acceptOrderRequest when the
// request's name matches a product that already exists (see
// findDuplicateProduct in calc.js) - rather than create a near-duplicate
// doc, it's really the same product, so only the requested quantity gets
// folded in. Everything else about the request (price, notes, custom
// fields, ...) is discarded - the existing product's own fields are left
// exactly as they were.
export function mergeOrderRequestIntoProduct(teamId, request, existingProduct, extraChanges = {}) {
  const batch = writeBatch(db)
  batch.update(doc(db, 'teams', teamId, 'products', existingProduct.id), {
    wantedCount: (existingProduct.wantedCount || 0) + (request.wantedCount || 0),
    ...extraChanges,
  })
  batch.delete(doc(db, 'teams', teamId, 'orderRequests', request.id))
  batch.set(
    doc(collection(db, 'teams', teamId, 'log')),
    logEntry('orderRequest', 'update', `Merged ${request.requestedBy}'s request into existing product "${existingProduct.name}"`)
  )
  return batch.commit()
}

// Takes the whole request (not just its id) - Orders.jsx already has it at
// the call site, so the log can name it without an extra read.
export function declineOrderRequest(teamId, request) {
  return Promise.all([
    deleteDoc(doc(db, 'teams', teamId, 'orderRequests', request.id)),
    logChange(teamId, 'orderRequest', 'delete', `Declined ${request.requestedBy}'s request for "${request.name}"`),
  ])
}

// Saving the attendance plans ([{ name, perWeek }], see AttendancePlansSection
// in Settings) follows plan renames onto the students on them - `renames` is
// old name -> new name. A student on a plan that was removed falls back to the
// first plan (see planForStudent in calc.js) without being touched here.
export async function updateAttendancePlans(teamId, settings, renames) {
  const writes = [
    (batch) => batch.update(doc(db, 'teams', teamId), settings),
    (batch) => batch.set(doc(db, 'teams', teamId, 'settings', 'products'), settings, { merge: true }),
    (batch) => batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('team', 'update', 'Updated attendance plans')),
  ]
  if (Object.keys(renames).length > 0) {
    const snap = await getDocs(collection(db, 'teams', teamId, 'students'))
    for (const d of snap.docs) {
      const next = renames[d.data().plan]
      if (next) writes.push((batch) => batch.update(d.ref, { plan: next }))
    }
  }
  await commitAll(writes)
}

// Saving the supplier list ([{ name, multiplier }], see SuppliersSection in
// Settings) follows renames onto products - `renames` is old name -> new
// name for rows that survived under a different one. A removed
// supplier's products keep its name as plain text (no multiplier any more)
// rather than being blanked, so nothing silently loses where it's bought.
export async function updateSuppliers(teamId, suppliers, renames) {
  const writes = [
    (batch) => batch.update(doc(db, 'teams', teamId), { suppliers }),
    (batch) => batch.set(doc(db, 'teams', teamId, 'settings', 'products'), { suppliers }, { merge: true }),
    (batch) => batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('supplier', 'update', 'Updated suppliers')),
  ]
  // Supplier used to be free text, so the same one is often spelled several
  // ways ("Saad Robot", "saad robot"). Every save also snaps any product
  // whose supplier matches a listed one ignoring case/spacing onto the
  // list's exact spelling.
  const canonical = new Map(suppliers.map((s) => [s.name.trim().toLowerCase(), s.name]))
  const snap = await getDocs(collection(db, 'teams', teamId, 'products'))
  for (const d of snap.docs) {
    const current = d.data().supplier || ''
    const renamed = renames[current] || current
    const next = canonical.get(renamed.trim().toLowerCase()) || renamed
    if (next !== current) writes.push((batch) => batch.update(d.ref, { supplier: next }))
  }
  await commitAll(writes)
}

// Purchases logged before pack sizes existed (see unitsPerPurchase in
// calc.js) have no `unitsPerPurchase` and only added `quantity` - packs - to
// stock. `fixes` comes from oldPackPurchases in calc.js: each one gets its
// pack size recorded and the missing quantity × (packSize - 1) units added to
// its product's stock, so 4 packs of 50 end up as the 200 they really were.
export function fixOldPackPurchases(teamId, fixes) {
  const writes = fixes.flatMap(({ purchase, packSize }) => [
    (batch) => batch.update(doc(db, 'teams', teamId, 'purchases', purchase.id), { unitsPerPurchase: packSize }),
    (batch) =>
      batch.update(doc(db, 'teams', teamId, 'products', purchase.productId), {
        countInInventory: increment(purchase.quantity * (packSize - 1)),
      }),
  ])
  writes.push((batch) =>
    batch.set(
      doc(collection(db, 'teams', teamId, 'log')),
      logEntry('purchase', 'update', `Fixed stock for ${fixes.length} purchase${fixes.length === 1 ? '' : 's'} logged in packs before pack sizes were set up`)
    )
  )
  return commitAll(writes)
}

// For an old pack purchase whose stock was already corrected by hand: records
// the pack size on it (so it leaves the "fix their stock" list in Settings)
// without touching any stock - fixOldPackPurchases above would add it twice.
export function markPackPurchaseFixed(teamId, { purchase, packSize }) {
  return Promise.all([
    updateDoc(doc(db, 'teams', teamId, 'purchases', purchase.id), { unitsPerPurchase: packSize }),
    logChange(teamId, 'purchase', 'update', `Marked the purchase of ${purchase.quantity} × "${purchase.productName}" as already fixed (stock left as it was)`),
  ])
}

// Logging a purchase (the "+ Log a purchase" button on Orders) takes a whole
// cart - everything bought in one order - in one go: each line restocks its
// product and gets its own dated purchase record (so spend per
// category/supplier stays right and any one can still be reverted), and the
// order as a whole is one entry in the change log. A record snapshots the
// product's name/category/price/currency rather than pointing at the product
// live (see DEFAULT_PURCHASE in calc.js), so it stays an accurate historical
// fact even if the product is later renamed, repriced, or deleted.
//
// `lines` are [{ product, quantity, unitsPer, unitPrice, currency, supplier }].
// `unitPrice` is what was paid per unit: the product's listed price times its
// supplier's multiplier (see effectivePrice in calc.js). `quantity` is in
// whatever unit Orders' to-buy counts (packs, for a product type with a pack
// size - see unitsPerPurchase in calc.js; meters, for spools): stock goes up
// by quantity x unitsPer, the cost stays quantity x unitPrice. `discrepancy` is what the order really cost minus the
// lines added up ({ amount, currency, category, supplier }, or null): it is
// logged as one extra line named "Cart discrepancy", a discount when negative
// (see logFakePurchase) so it comes off the spend.
export function logCart(teamId, lines, discrepancy) {
  const date = todayISO()
  const writes = []
  for (const line of lines) {
    const { product } = line
    writes.push((batch) =>
      batch.update(doc(db, 'teams', teamId, 'products', product.id), {
        countInInventory: increment(Math.round(line.quantity * line.unitsPer * 100) / 100),
      })
    )
    writes.push((batch) =>
      batch.set(doc(collection(db, 'teams', teamId, 'purchases')), {
        productId: product.id,
        productName: product.name,
        category: product.category || '',
        subcategory: product.subcategory || '',
        supplier: line.supplier || product.supplier || '',
        quantity: line.quantity,
        unitsPerPurchase: line.unitsPer,
        unitPrice: Number.isFinite(line.unitPrice) ? line.unitPrice : 0,
        currency: line.currency || 'NIS',
        date,
        dismissed: false,
      })
    )
  }
  const hasDiscrepancy = discrepancy && Math.abs(discrepancy.amount) > 0.005
  if (hasDiscrepancy) {
    writes.push((batch) =>
      batch.set(doc(collection(db, 'teams', teamId, 'purchases')), {
        productId: '',
        productName: 'Cart discrepancy',
        category: discrepancy.category || '',
        quantity: 1,
        unitPrice: discrepancy.amount,
        currency: discrepancy.currency,
        date,
        dismissed: false,
        supplier: discrepancy.supplier || '',
        ...(discrepancy.amount < 0 ? { discount: true } : {}),
      })
    )
  }
  const extra = hasDiscrepancy ? `, ${discrepancy.amount > 0 ? '+' : ''}${discrepancy.amount.toFixed(2)} ${discrepancy.currency} off the listed prices` : ''
  writes.push((batch) =>
    batch.set(
      doc(collection(db, 'teams', teamId, 'log')),
      logEntry('purchase', 'create', `Logged a cart of ${lines.length} item${lines.length === 1 ? '' : 's'} (${lines.map((l) => l.product.name).join(', ')})${extra}`)
    )
  )
  return commitAll(writes)
}

// Hides one purchase from Orders' Bought table without touching anything
// else about it - the stock it added and the money it counts toward the
// dashboard's "spent" total are unaffected. Contrast with revertPurchase
// below, which actually undoes it. Takes the whole purchase (not just its
// id) - Orders.jsx already has it at the call site, so the log can name it
// without an extra read.
export function dismissPurchase(teamId, purchase) {
  return Promise.all([
    updateDoc(doc(db, 'teams', teamId, 'purchases', purchase.id), { dismissed: true }),
    logChange(teamId, 'purchase', 'update', `Dismissed the purchase of ${purchase.quantity} × "${purchase.productName}" from Bought`),
  ])
}

// Fully undoes a logged purchase: deletes the record (so it stops counting
// toward spend) and, for a real product, gives back the stock it added.
// Uses increment rather than reading the product's current count first -
// the count may well have moved since the purchase (further purchases, a
// manual edit), and this only ever needs to remove exactly what THIS
// purchase itself added. A manual expense (see logFakePurchase) has no
// productId - there's no real stock to give back, so that half is skipped
// and this just deletes the record.
export function revertPurchase(teamId, purchase) {
  const batch = writeBatch(db)
  batch.delete(doc(db, 'teams', teamId, 'purchases', purchase.id))
  if (purchase.productId) {
    batch.update(doc(db, 'teams', teamId, 'products', purchase.productId), {
      countInInventory: increment(-purchasedUnits(purchase)),
    })
  }
  batch.set(
    doc(collection(db, 'teams', teamId, 'log')),
    logEntry('purchase', 'delete', `Reverted the purchase of ${purchase.quantity} × "${purchase.productName}"`)
  )
  return batch.commit()
}

// Shipping (the "+ Add shipping" button there) is a plain positive one
// flagged `shipping: true`, so the dashboard can show it per supplier.
//
// A discount (the "+ Add a discount" button there) is the same thing with a
// negative price and `discount: true` - e.g. 575 off a whole order from a
// supplier - so it comes straight off totalSpent/spentByCategory without
// touching any product's price or stock.
//
// A manual expense (the "+ Add a manual expense" button on the Bought
// items page) - money spent on something that was never a real product and
// never needs to be. It's the same purchases doc shape logPurchase writes,
// just with no productId and no inventory update, so it counts toward
// totalSpent/spentByCategory (and shows up in Orders' own Bought table,
// which never dereferences productId) exactly like a real one does.
export function logFakePurchase(teamId, purchase) {
  const batch = writeBatch(db)
  batch.set(doc(collection(db, 'teams', teamId, 'purchases')), {
    productId: '',
    productName: purchase.productName,
    category: purchase.category || '',
    quantity: purchase.quantity,
    unitPrice: purchase.unitPrice,
    currency: purchase.currency,
    date: purchase.date,
    dismissed: false,
    supplier: purchase.supplier || '',
    ...(purchase.discount ? { discount: true } : {}),
    ...(purchase.shipping ? { shipping: true } : {}),
  })
  batch.set(
    doc(collection(db, 'teams', teamId, 'log')),
    logEntry(
      'purchase',
      'create',
      purchase.discount
        ? `Logged a discount of ${-purchase.unitPrice} ${purchase.currency} ("${purchase.productName}")`
        : purchase.shipping
          ? `Logged shipping of ${purchase.unitPrice} ${purchase.currency} ("${purchase.productName}")`
          : `Logged a manual expense of ${purchase.quantity} × "${purchase.productName}"`
    )
  )
  return batch.commit()
}

// Admin-side CRUD for systems (see DEFAULT_SYSTEM in calc.js) - students
// manage their own the same way but through communityDb directly (see
// MySystems.jsx), the same split as products vs. orderRequests.
//
// `inventoryDeltas` (see consumableInventoryDeltas in calc.js) applies each
// consumable-category product's real stock change alongside the system
// write, in the same batch, so a system's claim on a consumable and that
// product's actual stock can never end up out of sync with each other.
export function addSystem(teamId, system, inventoryDeltas = []) {
  const writes = [
    (batch) => batch.set(doc(collection(db, 'teams', teamId, 'systems')), system),
    (batch) => batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('system', 'create', `Added system "${system.name}"`)),
    ...inventoryDeltas.map(
      ({ productId, delta }) =>
        (batch) =>
          batch.update(doc(db, 'teams', teamId, 'products', productId), { countInInventory: increment(-delta) })
    ),
  ]
  return commitAll(writes)
}

export function updateSystem(teamId, systemId, changes, inventoryDeltas = []) {
  const writes = [
    (batch) => batch.update(doc(db, 'teams', teamId, 'systems', systemId), changes),
    (batch) =>
      batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('system', 'update', `Updated system "${changes.name || systemId}"`)),
    ...inventoryDeltas.map(
      ({ productId, delta }) =>
        (batch) =>
          batch.update(doc(db, 'teams', teamId, 'products', productId), { countInInventory: increment(-delta) })
    ),
  ]
  return commitAll(writes)
}

// Takes the whole system (not just its id) - Systems.jsx already has it at
// the call site, so the log can name it without an extra read. Deleting a
// system returns every consumable it claimed (`inventoryDeltas` is the same
// shape as add/updateSystem's, computed by the caller with an empty
// `newNeeds`).
export function deleteSystem(teamId, system, inventoryDeltas = []) {
  const writes = [
    (batch) => batch.delete(doc(db, 'teams', teamId, 'systems', system.id)),
    (batch) => batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('system', 'delete', `Deleted system "${system.name}"`)),
    ...inventoryDeltas.map(
      ({ productId, delta }) =>
        (batch) =>
          batch.update(doc(db, 'teams', teamId, 'products', productId), { countInInventory: increment(-delta) })
    ),
  ]
  return commitAll(writes)
}

// --- Borrowing -------------------------------------------------------------
// Loans to and from other teams (see Borrowing.jsx). `inventoryDeltas`
// (see loanInventoryDeltas in calc.js) applies what lending one of our own
// products does to it - reserving it via `lentOut`, or taking a consumable
// off its real stock - in the same batch as the loan itself, so a loan and
// the stock it holds can never drift apart, same as addSystem.
function loanInventoryWrites(teamId, inventoryDeltas) {
  return inventoryDeltas.map(
    ({ productId, field, delta }) =>
      (batch) =>
        batch.update(doc(db, 'teams', teamId, 'products', productId), { [field]: increment(delta) })
  )
}

function loanLabel(loan) {
  const direction = loan.direction === 'borrowed' ? 'from' : 'to'
  return `${loan.quantity}× "${loan.itemName}" ${direction} team ${loan.teamNumber}`
}

export function addLoan(teamId, loan, inventoryDeltas = []) {
  const verb = loan.direction === 'borrowed' ? 'Borrowed' : 'Lent'
  return commitAll([
    (batch) => batch.set(doc(collection(db, 'teams', teamId, 'loans')), loan),
    (batch) => batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('loan', 'create', `${verb} ${loanLabel(loan)}`)),
    ...loanInventoryWrites(teamId, inventoryDeltas),
  ])
}

export function updateLoan(teamId, loanId, loan, inventoryDeltas = [], summary = null) {
  return commitAll([
    (batch) => batch.update(doc(db, 'teams', teamId, 'loans', loanId), loan),
    (batch) =>
      batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('loan', 'update', summary || `Updated loan of ${loanLabel(loan)}`)),
    ...loanInventoryWrites(teamId, inventoryDeltas),
  ])
}

export function deleteLoan(teamId, loan, inventoryDeltas = []) {
  return commitAll([
    (batch) => batch.delete(doc(db, 'teams', teamId, 'loans', loan.id)),
    (batch) => batch.set(doc(collection(db, 'teams', teamId, 'log')), logEntry('loan', 'delete', `Deleted loan of ${loanLabel(loan)}`)),
    ...loanInventoryWrites(teamId, inventoryDeltas),
  ])
}

// Tasks (see tasks.js): admin-side writes, each with a change-log entry.
// Task leads do the same through communityDb (see MyTasks.jsx).
//
// A task with a date lands on the team's Google Calendar like events do (all
// day; a start-to-due range is one multi-day entry). That sync only happens
// here, in an admin's browser, so `calendarSynced` remembers which version of
// the task the calendar last got - syncStaleTaskCalendars catches up whatever
// a task lead changed since.
const taskCalendarKey = (task) => [task.title, task.startDate || '', task.dueDate || '', task.assigneeId || '', task.division || ''].join('|')

function taskCalendarArgs(task, assigneeName) {
  const date = task.startDate || task.dueDate || ''
  const endDate = task.dueDate && task.dueDate >= date ? task.dueDate : date
  return {
    title: `Task: ${task.title}`,
    date,
    endDate,
    description: [assigneeName && `Assigned to ${assigneeName}`, task.division && `Division: ${task.division}`].filter(Boolean).join('\n'),
    previousEventId: task.googleCalendarEventId,
  }
}

// false when nobody has connected Google Calendar in this session (nothing
// was synced, so the task stays marked as stale), true otherwise.
async function syncTaskCalendar(teamId, task, assigneeName) {
  if (!(await ensureGoogleCalendarToken())) return false
  const ref = doc(db, 'teams', teamId, 'tasks', task.id)
  const ok = await syncDocCalendarEvent(ref, taskCalendarArgs(task, assigneeName))
  const key = taskCalendarKey(task)
  if (ok && key !== task.calendarSynced) await updateDoc(ref, { calendarSynced: key })
  return ok
}

export async function createTask(teamId, task, assigneeName) {
  const [ref] = await Promise.all([
    writeTask(db, teamId, null, task, auth.currentUser?.uid || ''),
    logChange(teamId, 'task', 'create', `Added task "${task.title}"`),
  ])
  await syncTaskCalendar(teamId, { ...task, id: ref.id }, assigneeName)
  return ref.id
}

// Turns the placeholders for tasks that did not exist yet (see pendingTask in
// lib/sessionTasks.js) into real tasks, in the first status and - when the
// meeting is for one division - that division, and returns the list as it is
// stored on the meeting: { id, title } each.
export async function createPendingTasks(teamId, entries, { statusId, division }) {
  const saved = []
  for (const entry of entries) {
    if (!entry.isNew) {
      saved.push({ id: entry.id, title: entry.title })
      continue
    }
    const id = await createTask(teamId, { ...EMPTY_TASK, title: entry.title, statusId, division: division && division !== 'all' ? division : '' }, '')
    saved.push({ id, title: entry.title })
  }
  return saved
}

// `previous` is the task as it was (it carries the linked calendar event).
const adminName = () => auth.currentUser?.displayName || auth.currentUser?.email || 'Admin'

// `ctx` ({ statuses, students }) lets the change be written into the task's
// history ("Status: To do → Doing").
export async function updateTask(teamId, previous, task, assigneeName, ctx) {
  const change = ctx ? describeChange(previous, task, ctx) : ''
  await Promise.all([
    writeTask(db, teamId, previous.id, change ? { ...task, history: historyUnion(adminName(), change) } : task, auth.currentUser?.uid || ''),
    logChange(teamId, 'task', 'update', `Updated task "${task.title}"`),
  ])
  await syncTaskCalendar(teamId, { ...previous, ...task }, assigneeName)
}

// A finished repeating task: create its next copy (see spawnNextOccurrence).
export async function spawnRecurringTask(teamId, task, firstStatusId, students) {
  const created = await spawnNextOccurrence(db, teamId, task, firstStatusId, auth.currentUser?.uid || '')
  if (!created) return null
  await logChange(teamId, 'task', 'create', `Added next "${task.title}" (repeating task)`)
  await syncTaskCalendar(teamId, created, students.find((s) => s.id === created.assigneeId)?.fullName || '')
  return created
}

export function decideTaskRequest(teamId, request, decision, reason = '') {
  return Promise.all([
    writeTaskRequestDecision(db, teamId, request.id, decision, auth.currentUser?.uid || '', reason),
    logChange(teamId, 'task', 'update', `${decision === 'accepted' ? 'Accepted' : 'Declined'} task request "${request.title}"`),
  ])
}

export function commentOnTask(teamId, taskId, text) {
  const user = auth.currentUser
  return addTaskComment(db, teamId, taskId, text, user?.displayName || user?.email || 'Admin', user?.uid || '')
}

export function setTaskStatus(teamId, task, statusName, statusId, extra = {}) {
  return Promise.all([
    moveTask(db, teamId, task.id, statusId, auth.currentUser?.uid || '', { doneRequested: false, history: historyUnion(adminName(), `Moved to ${statusName}`), ...extra }),
    logChange(teamId, 'task', 'update', `Moved task "${task.title}" to ${statusName}`),
  ])
}

export async function deleteTask(teamId, task) {
  const entry = await saveToTrash(teamId, 'task', doc(db, 'teams', teamId, 'tasks', task.id), task.title)
  await Promise.all([
    removeTask(db, teamId, task.id),
    logChange(teamId, 'task', 'delete', `Deleted task "${task.title}"`),
    deleteCalendarEvent(task.googleCalendarEventId),
  ])
  return entry
}

// --- Competition: matches and their checklists (lib/matches.js) ------------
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
export async function deleteMatch(teamId, match) {
  const ref = doc(db, 'teams', teamId, 'matches', match.id)
  const entry = await saveToTrash(teamId, 'match', ref, `${match.label || match.date}`, { settle: settleSoon })
  await Promise.all([settleSoon(deleteDoc(ref)), settleSoon(logChange(teamId, 'match', 'delete', `Deleted match "${match.label || match.date}"`))])
  return entry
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

// --- Recently deleted ----------------------------------------------------
// See lib/trash.js: a deleted student, meeting or task is kept here for a month.

// Puts the item back exactly as it was (same id, so everything that points at
// it - attendance, assignments - connects again) and removes it from the list.
export async function restoreFromTrash(teamId, entry) {
  const collectionName = TRASH_COLLECTIONS[entry.kind]
  if (!collectionName) throw new Error(`Unknown kind: ${entry.kind}`)
  await settleSoon(setDoc(doc(db, 'teams', teamId, collectionName, entry.originalId), restoredData(entry.kind, entry.data)))
  await settleSoon(deleteDoc(doc(db, 'teams', teamId, 'trash', entry.id)))
  await settleSoon(logChange(teamId, entry.kind, 'create', `Restored ${entry.kind} "${entry.label}" from Recently deleted`))
}

export function deleteForever(teamId, entry) {
  return deleteDoc(doc(db, 'teams', teamId, 'trash', entry.id))
}

// Clears copies older than TRASH_DAYS; run when the list is opened (there is
// no server to do it on a schedule).
export async function purgeOldTrash(teamId) {
  const cutoff = new Date(Date.now() - TRASH_DAYS * 86400000).toISOString()
  const snap = await getDocs(query(collection(db, 'teams', teamId, 'trash'), where('deletedAt', '<', cutoff)))
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)))
}

// --- Reported problems ---------------------------------------------------
// See lib/errorReport.js. Cleared by an admin, and anything over a month old
// goes when the list is opened.
export async function clearErrors(teamId, errors) {
  await Promise.all(errors.map((e) => deleteDoc(doc(db, 'teams', teamId, 'errors', e.id))))
}

export async function purgeOldErrors(teamId) {
  const cutoff = new Date(Date.now() - 30 * 86400000).toISOString()
  const snap = await getDocs(query(collection(db, 'teams', teamId, 'errors'), where('at', '<', cutoff)))
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)))
}

export function updateTaskStatuses(teamId, statuses) {
  return Promise.all([saveTaskStatuses(db, teamId, statuses), logChange(teamId, 'task', 'update', 'Updated task statuses')])
}

// Tasks whose calendar entry is out of date (changed by a task lead, or made
// while nobody was connected) - what the Tasks page asks to catch up on.
export function staleCalendarTasks(tasks) {
  return tasks.filter((t) => (t.startDate || t.dueDate || t.googleCalendarEventId) && taskCalendarKey(t) !== t.calendarSynced)
}

// One at a time, like syncAllDatesToCalendar (Google rate-limits bursts).
export async function syncStaleTaskCalendars(teamId, tasks, students) {
  for (const task of staleCalendarTasks(tasks)) {
    const name = students.find((s) => s.id === task.assigneeId)?.fullName || ''
    if (!(await syncTaskCalendar(teamId, task, name))) return
  }
}
