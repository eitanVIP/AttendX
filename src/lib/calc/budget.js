import { convertPrice } from '../currency'
import { NO_SUPPLIERS, canonicalSupplier, computeToBuy, computeTotalPrice, effectivePrice, supplierShipping, unitsPerPurchase } from './products'

// Purchases logged before pack sizes existed: no `unitsPerPurchase` on the
// record, for a product whose type now has a pack size above 1. Those added
// packs to stock as if they were units - see fixOldPackPurchases in actions.js.
export function oldPackPurchases(purchases, products, productTypes) {
  const byId = new Map(products.map((p) => [p.id, p]))
  return purchases.flatMap((purchase) => {
    const product = purchase.productId && purchase.unitsPerPurchase === undefined && byId.get(purchase.productId)
    const packSize = product ? unitsPerPurchase(product, productTypes) : 1
    return packSize > 1 ? [{ purchase, product, packSize }] : []
  })
}

// A logged purchase's quantity in real units (packs × pack size).
export function purchasedUnits(purchase) {
  return (purchase.quantity || 0) * (purchase.unitsPerPurchase || 1)
}

// "200 (4 × 50)" for a pack purchase, just "4" otherwise.
export function formatPurchasedQuantity(purchase) {
  if (purchase.discount || purchase.shipping) return '—'
  const per = purchase.unitsPerPurchase || 1
  return per === 1 ? String(purchase.quantity) : `${purchasedUnits(purchase)} (${purchase.quantity} × ${per})`
}

// A logged purchase (see logPurchase in actions.js) snapshots the product's
// name/category/price/currency onto its own doc rather than pointing at the
// product live - a purchase is a historical fact ("this is what we paid on
// this date"), so it shouldn't silently change if the product is later
// renamed, recategorized, repriced, or deleted outright.
export const DEFAULT_PURCHASE = { productId: '', productName: '', category: '', subcategory: '', quantity: 0, unitPrice: 0, currency: 'NIS', date: '', dismissed: false }

// Every logged purchase's cost, in the team's preferred currency, bucketed
// by the category it was bought under (an empty/missing one groups as '' -
// callers label that "Uncategorized"). Dismissed purchases still count -
// dismissing only hides a row from Orders' Bought table (see
// dismissPurchase in actions.js), it doesn't undo the money already spent.
export function spentByCategory(purchases, rates, preferred) {
  const totals = {}
  for (const p of purchases) {
    const converted = convertPrice(p.unitPrice, p.currency, preferred, rates) ?? 0
    const key = p.category || ''
    totals[key] = (totals[key] || 0) + converted * (p.quantity || 0)
  }
  return totals
}

export function totalSpent(purchases, rates, preferred) {
  return Object.values(spentByCategory(purchases, rates, preferred)).reduce((a, b) => a + b, 0)
}

// Everything still left to buy across the whole catalogue, added up in the
// team's preferred currency - the same per-product to-buy math Orders and
// Inventory already show (computeToBuy/computeTotalPrice), just totalled.
// An individual product's broken formula (total.value === null) is left out
// of the sum rather than poisoning it - Orders/Inventory already surface
// that error on the product's own row.
// Prices include each product's supplier markup (see effectivePrice).
export function toBuyCostByCategory(products, productTypes, suppliers, rates, preferred) {
  const totals = {}
  for (const p of products) {
    const converted = convertPrice(effectivePrice(p, suppliers), p.currency, preferred, rates)
    const toBuy = computeToBuy(p, productTypes)
    const total = computeTotalPrice(p, productTypes, converted, toBuy.value)
    const key = p.category || ''
    totals[key] = (totals[key] || 0) + (total.value || 0)
  }
  return totals
}

export function totalToBuyCost(products, productTypes, suppliers, rates, preferred) {
  return Object.values(toBuyCostByCategory(products, productTypes, suppliers, rates, preferred)).reduce((a, b) => a + b, 0)
}

// How the one total budget is being split up, per category, as the Orders
// tab sees it: what's already been bought (logged purchases) plus what's
// still left to buy. Nobody types a per-category budget - the point is to
// see where the money is going and whether the whole thing still fits
// under the single team budget. Biggest category first; categories with
// nothing on either side are left out.
export function plannedSpendByCategory(spending, toBuyCosts) {
  const keys = new Set([...Object.keys(spending), ...Object.keys(toBuyCosts)])
  return [...keys]
    .map((category) => {
      const spent = spending[category] || 0
      const toBuy = toBuyCosts[category] || 0
      return { category, spent, toBuy, planned: spent + toBuy }
    })
    .filter((r) => r.planned > 0)
    .sort((x, y) => y.planned - x.planned)
}

// The dashboard's per-supplier table, in the preferred currency:
//   spent            - logged purchases, plus shipping and discounts logged
//                      against that supplier. A purchase logged before
//                      purchases recorded their supplier falls back to the
//                      product's current one.
//   toBuy            - what's still on Orders from that supplier.
//   expectedShipping - the supplier's shipping per order (Settings), once,
//                      only while something is still to buy from them.
//   projected        - all three together.
// A blank supplier is its own '' row (manual expenses, unassigned products).
export function supplierBudgetRows(purchases, products, productTypes, suppliers, rates, preferred) {
  const productsById = new Map(products.map((p) => [p.id, p]))
  const rows = new Map()
  const row = (name) => {
    const supplier = canonicalSupplier(name, suppliers)
    if (!rows.has(supplier)) rows.set(supplier, { supplier, spent: 0, toBuy: 0, expectedShipping: 0, projected: 0 })
    return rows.get(supplier)
  }
  for (const p of purchases) {
    const name = p.supplier ?? productsById.get(p.productId)?.supplier ?? ''
    row(name).spent += (convertPrice(p.unitPrice, p.currency, preferred, rates) ?? 0) * (p.quantity || 0)
  }
  for (const p of products) {
    const converted = convertPrice(effectivePrice(p, suppliers), p.currency, preferred, rates)
    const toBuy = computeToBuy(p, productTypes)
    const total = computeTotalPrice(p, productTypes, converted, toBuy.value).value || 0
    if (total > 0) row(p.supplier).toBuy += total
  }
  for (const r of rows.values()) {
    r.expectedShipping = r.toBuy > 0 ? supplierShipping(r.supplier, suppliers) : 0
    r.projected = r.spent + r.toBuy + r.expectedShipping
  }
  return [...rows.values()]
    .filter((r) => Math.abs(r.spent) > 0.005 || r.toBuy > 0)
    .sort((a, b) => b.projected - a.projected)
}

// A supplier's optional order range (team.suppliers[].orderMin/orderMax, in
// orderCurrency, USD when unset): e.g. Amazon ships free from 45 USD, and
// stays under customs at 75 USD. Either end may be blank. null when the
// supplier has no range.
export function supplierOrderRange(name, suppliers) {
  const wanted = (name || '').trim().toLowerCase()
  const match = wanted && (suppliers || NO_SUPPLIERS).find((s) => s.name.trim().toLowerCase() === wanted)
  const min = Number(match?.orderMin) > 0 ? Number(match.orderMin) : 0
  const max = Number(match?.orderMax) > 0 ? Number(match.orderMax) : 0
  if (!min && !max) return null
  return { min, max, currency: match.orderCurrency || 'USD' }
}

// Where `total` (everything still to buy from this supplier, in the team's
// preferred currency, shipping not included) sits against the supplier's
// range. The range is per shipment and the buying can be split into as many
// shipments as needed, so the question is whether some number of shipments
// each lands between min and max (orders = how many, fewest first):
//   in    - it splits cleanly
//   below - short: the total itself is under the minimum (orders 1), or the
//           nearest fix is adding `gap` to fill `orders` shipments
//   above - the nearest fix is trimming `gap` to fit `orders` shipments
// min/max/gap are in the preferred currency (0 = no limit on that side).
// Item sizes aren't considered here - a spool can't be split - only the money.
// null when there is nothing to buy, no range, or the range's currency has
// no exchange rate.
export function orderRangeStatus(name, total, suppliers, rates, preferred) {
  const range = supplierOrderRange(name, suppliers)
  if (!range || !(total > 0)) return null
  const min = range.min ? convertPrice(range.min, range.currency, preferred, rates) : 0
  const max = range.max ? convertPrice(range.max, range.currency, preferred, rates) : 0
  if (min === null || max === null) return null
  const result = (state, gap, orders) => ({ state, gap, orders, min, max, range })

  if (min && total < min) return result('below', min - total, 1)
  const fewest = max ? Math.ceil(total / max - 1e-9) : 1
  const most = min ? Math.floor(total / min + 1e-9) : Infinity
  if (fewest <= most) return result('in', 0, fewest)
  // Between what `fewest - 1` shipments can hold and what `fewest` need.
  const add = fewest * min - total
  const trim = total - (fewest - 1) * max
  return add <= trim ? result('below', add, fewest) : result('above', trim, fewest - 1)
}

// One line for the UI, e.g. "Order range 167-278 NIS per shipment (45-75
// USD): 600 NIS fits 3 shipments of about 200 each."
export function orderRangeText(status, total, preferred) {
  const { min, max, range, orders } = status
  const ends = (lo, hi, unit) => (lo && hi ? `${lo}-${hi} ${unit}` : lo ? `from ${lo} ${unit}` : `up to ${hi} ${unit}`)
  const inPreferred = ends(Math.round(min) || 0, Math.round(max) || 0, preferred)
  const original = ends(range.min, range.max, range.currency)
  const head = `Order range ${inPreferred} per shipment${range.currency === preferred ? '' : ` (${original})`}: ${Math.round(total)} ${preferred}`
  const gap = Math.round(status.gap)
  if (status.state === 'in') {
    return orders === 1
      ? `${head}, fits one shipment.`
      : `${head}, fits ${orders} shipments of about ${Math.round(total / orders)} each.`
  }
  if (status.state === 'below') {
    return orders === 1
      ? `${head}, ${gap} below the minimum.`
      : `${head}, ${gap} more would fill ${orders} shipments.`
  }
  return `${head}, ${gap} less would fit ${orders} shipment${orders === 1 ? '' : 's'}.`
}

export function totalBudget(categoryBudgets) {
  return Object.values(categoryBudgets || {}).reduce((sum, b) => sum + (Number(b) || 0), 0)
}

// The dashboard's "budget remaining" pie: every budgeted category gets an
// equal-sized wedge of the circle regardless of how big its own budget is
// (so a small category fully spent looks just as significant as a large
// one), sized down by however much of ITS OWN budget is left - the rest of
// each wedge (the spent-away part) isn't drawn per-category at all, it's
// folded into one shared grey slice that grows toward the whole pie as
// categories get spent through, however many of them there are. A category
// spent past 100% of its budget (allowed - budgets aren't hard limits)
// contributes 0 remaining and its full wedge to grey, never negative.
//
// `percent` is that wedge's actual size in the shared pie (out of 100
// across every category); `remainingPercent` is the same category's own
// remaining fraction out of its OWN budget (out of 100 on its own) - the
// number worth showing next to the wedge, since "22%" of a pie carved into
// N equal wedges reads as a fraction of the whole team's budget, not of
// that one category's, and callers that want the wedge's own two-slice
// remaining/spent split (see PieChart) can build it directly from
// `remainingPercent` without the cross-category weighting.
export function budgetRemainingSlices(categoryBudgets, spending) {
  const entries = Object.entries(categoryBudgets || {}).filter(([, budget]) => budget > 0)
  if (entries.length === 0) return { slices: [], spentPercent: 0 }
  const weight = 100 / entries.length
  let spentPercent = 0
  const slices = entries.map(([category, budget]) => {
    const spent = spending[category] || 0
    const spentFraction = Math.min(1, Math.max(0, spent / budget))
    const percent = weight * (1 - spentFraction)
    spentPercent += weight * spentFraction
    return { category, percent, remainingPercent: (1 - spentFraction) * 100, budget, spent }
  })
  return { slices, spentPercent }
}
