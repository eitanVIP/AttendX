import { addDoc, collection, deleteDoc, doc, updateDoc, writeBatch } from 'firebase/firestore'
import { db } from '../../firebase'
import { commitAll, logChange, logEntry } from './core'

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
