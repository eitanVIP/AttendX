import { todayISO } from './dates'

// A "system" is what a student is building (e.g. "Shooting mechanism") -
// see MySystems.jsx (student) and Systems.jsx (admin) - and `needs` is the
// list of { productId, quantity } it claims from the shared inventory.
export const DEFAULT_SYSTEM = { studentId: '', name: '', needs: [] }

// Sums each product's claimed quantity across every system except
// `excludeSystemId` (the one currently being created/edited, so its own
// existing claim doesn't count against itself) - the basis for how much of
// a product a system can still claim. Deliberately global across every
// student's systems, not just the current student's own - two students
// both wanting the same gears have to split one shared pool, not two.
export function usedQuantitiesByProduct(systems, excludeSystemId) {
  const used = {}
  for (const system of systems) {
    if (system.id === excludeSystemId) continue
    for (const need of system.needs || []) {
      used[need.productId] = (used[need.productId] || 0) + (Number(need.quantity) || 0)
    }
  }
  return used
}

// Whether a product is one an admin has flagged as consumable (see the
// "Consumable" checkbox in ProductForm, and consumableInventoryDeltas
// below) - a product that's actually used up once claimed by a system
// (glue, zip ties, sheet stock), rather than merely reserved while it's
// still physically in the bin (a motor, a sensor).
export function isConsumableProduct(product) {
  return !!product.consumable
}

// How much of a product is still free to claim. For a reusable (non-
// consumable) product that's what's in stock minus what every OTHER system
// has already claimed (see usedQuantitiesByProduct above) - a logical
// reservation, since the stock itself isn't touched until something is
// actually built. For a consumable product, claiming it already decrements
// the real stock (see consumableInventoryDeltas) the moment a system is
// saved, so the count itself is already the true remaining amount - adding
// usedQuantities on top would double-subtract everyone else's claims.
// Never floored at 0 for the reusable case - a system is allowed to claim
// more of a product than is actually free (NeedsTable then offers to
// auto-request an order for the shortfall), so "available" has to be able
// to show the resulting deficit rather than hiding it behind a 0.
// A reusable product lent to another team (see loanStockEffect below) is
// still ours and still counted in stock, but it isn't in the bin to claim -
// `lentOut` takes it out of what's available the same way a system's claim
// does. A lent consumable already came off countInInventory itself.
export function availableForProduct(product, usedQuantities) {
  if (isConsumableProduct(product)) return product.countInInventory || 0
  const used = usedQuantities[product.id] || 0
  return (product.countInInventory || 0) - used - (product.lentOut || 0)
}

// A loan is one item going to or coming from another FRC team (see
// Borrowing.jsx). Only direction, item, quantity and the other team's
// number are required - everything else is optional. `lentOn` defaults to
// the day it's entered; `returnedOn` stays blank until it comes back.
export const DEFAULT_LOAN = {
  direction: 'lent',
  productId: '',
  itemName: '',
  quantity: 1,
  teamNumber: '',
  teamName: '',
  // Who on the other team to call to get it back (or to return it to) -
  // a student, their captain, a mentor. Optional, like everything below.
  contactName: '',
  contactRole: '',
  contactPhone: '',
  studentId: '',
  event: '',
  lentOn: '',
  dueDate: '',
  returnedOn: '',
  notes: '',
  // How lending this item touched our inventory, decided once when the
  // product is picked (from its own `consumable` flag at that moment) so
  // returning it undoes exactly what lending did even if the product's
  // flag has been flipped since: 'lentOut' reserves it like a system claim
  // does, 'count' takes it off countInInventory like a consumable claim.
  stockEffect: '',
}

export function isLoanOpen(loan) {
  return !loan.returnedOn
}

export function isLoanOverdue(loan, today = todayISO()) {
  return isLoanOpen(loan) && !!loan.dueDate && loan.dueDate < today
}

export function loanStockEffectFor(product) {
  if (!product) return ''
  return isConsumableProduct(product) ? 'count' : 'lentOut'
}

// What a loan is currently doing to our inventory - nothing unless it's an
// open loan of one of OUR products to another team. Borrowed items never
// touch inventory; they live only on the Borrowing page.
function loanStockEffect(loan) {
  if (!loan || loan.direction !== 'lent' || !loan.productId || !isLoanOpen(loan)) return null
  const quantity = Number(loan.quantity) || 0
  if (loan.stockEffect === 'count') return { productId: loan.productId, field: 'countInInventory', delta: -quantity }
  if (loan.stockEffect === 'lentOut') return { productId: loan.productId, field: 'lentOut', delta: quantity }
  return null
}

// The product writes going from `oldLoan` to `newLoan` implies (either can
// be null - a brand-new loan, or one being deleted). Undoes the old effect
// and applies the new one, merged per product and field, so marking a loan
// returned, editing its quantity, or deleting it all come out right. Skips
// products that no longer exist - a product deleted while lent out has
// nothing left to give the stock back to.
export function loanInventoryDeltas(oldLoan, newLoan, products) {
  const totals = new Map()
  const add = (effect, sign) => {
    if (!effect) return
    const key = `${effect.productId}|${effect.field}`
    const prev = totals.get(key) || { productId: effect.productId, field: effect.field, delta: 0 }
    totals.set(key, { ...prev, delta: prev.delta + sign * effect.delta })
  }
  add(loanStockEffect(oldLoan), -1)
  add(loanStockEffect(newLoan), 1)
  const existing = new Set(products.map((p) => p.id))
  return [...totals.values()].filter((d) => d.delta !== 0 && existing.has(d.productId))
}

// Every need in a system that claims more of a product than's actually
// available (see availableForProduct above) - the basis for the "request an
// order for the difference?" prompt in Systems.jsx/MySystems.jsx. Computed
// once at submit time (not per-field on blur) so the prompt is tied to the
// Add/Save button itself and can't be skipped by pressing Enter, which
// submits the form before a blur handler on the field you were just typing
// in ever runs.
export function overallocatedNeeds(needs, products, usedQuantities) {
  return needs
    .map((n) => {
      const product = products.find((p) => p.id === n.productId)
      if (!product) return null
      const max = availableForProduct(product, usedQuantities)
      if (n.quantity <= max) return null
      return { product, quantity: n.quantity, max, shortfall: n.quantity - max }
    })
    .filter(Boolean)
}

// The real-stock adjustment a system's needs imply for consumable products
// only (see isConsumableProduct above) - reusable products are untouched,
// since claiming one is a logical reservation, not a physical consumption.
// A positive delta means MORE was just claimed (stock should go DOWN by
// that much); negative means less was claimed, or the system was deleted
// outright (`newNeeds` = []), so that much comes back. Callers apply it as
// `countInInventory: increment(-delta)` alongside the system write itself,
// in the same batch, so stock and the system's own needs can never end up
// out of sync with each other.
export function consumableInventoryDeltas(oldNeeds, newNeeds, products) {
  const oldMap = Object.fromEntries((oldNeeds || []).map((n) => [n.productId, n.quantity]))
  const newMap = Object.fromEntries((newNeeds || []).map((n) => [n.productId, n.quantity]))
  const deltas = []
  for (const productId of new Set([...Object.keys(oldMap), ...Object.keys(newMap)])) {
    const product = products.find((p) => p.id === productId)
    if (!product || !isConsumableProduct(product)) continue
    const delta = (newMap[productId] || 0) - (oldMap[productId] || 0)
    if (delta !== 0) deltas.push({ productId, delta })
  }
  return deltas
}
