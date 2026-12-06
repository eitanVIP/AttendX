import { collection, deleteField, doc, getDocs } from 'firebase/firestore'
import { db } from '../../firebase'
import { normalizeStudent, remapStudentDivisions } from '../calc'
import { commitAll, logEntry } from './core'
import { productSettingsMirror } from './team'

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
