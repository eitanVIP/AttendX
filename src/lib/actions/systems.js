import { collection, doc, increment } from 'firebase/firestore'
import { db } from '../../firebase'
import { commitAll, logEntry } from './core'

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
