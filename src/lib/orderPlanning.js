import { useMemo } from 'react'
import {
  canonicalSupplier,
  computeToBuy,
  computeTotalPrice,
  effectivePrice,
  formatMeters,
  orderRangeStatus,
  orderRangeText,
  parseSpools,
  planSpools,
  supplierMultiplier,
  supplierOrderRange,
} from './calc'
import { convertPrice } from './currency'
import { downloadCSV } from './csv'

// What the Orders page works out from the products: what still needs buying
// (with the numbers the export needs), the planned spools, and where each
// ranged supplier's order stands. `settings` is { productTypes, suppliers,
// rates, preferred } from the team.

// Label for products with no supplier in the supplier lists.
export const NO_SUPPLIER_LABEL = '(no supplier)'

// Everything the main table lists (to buy isn't 0), with the numbers the
// export needs - deliberately not narrowed by the on-screen filters, so the
// export panel's own choices are the only thing deciding what is in the file.
// Suppliers are matched case-insensitively ("Scope" and "scope" are one
// supplier) and shown under the spelling from Settings when there is one.
export function orderLines(products, { productTypes, suppliers, rates, preferred }) {
  return products.flatMap((p) => {
    const toBuy = computeToBuy(p, productTypes)
    if (toBuy.value === 0) return []
    const price = effectivePrice(p, suppliers)
    const converted = convertPrice(price, p.currency, preferred, rates)
    const total = computeTotalPrice(p, productTypes, converted, toBuy.value)
    const supplier = canonicalSupplier(p.supplier, suppliers)
    return [
      {
        product: p,
        price: converted !== null ? converted.toFixed(2) : price,
        toBuy: toBuy.value !== null ? toBuy.value : '',
        total: total.value !== null ? total.value : null,
        supplier,
        supplierKey: supplier.toLowerCase(),
        missingPrice: !(Number(price) > 0),
      },
    ]
  })
}

// The suppliers the lines come from, once each, by name.
export function supplierOptions(lines) {
  const byKey = new Map()
  for (const line of lines) if (!byKey.has(line.supplierKey)) byKey.set(line.supplierKey, line.supplier)
  return [...byKey].map(([key, label]) => ({ key, label: label || NO_SUPPLIER_LABEL })).sort((a, b) => a.label.localeCompare(b.label))
}

// Products with spool sizes (see the product form): the cheapest spools that
// cover what still needs buying. A spool can't be split between shipments,
// so one dearer than the supplier's per-shipment maximum is skipped.
export function spoolPlansFor(products, { productTypes, suppliers, rates, preferred }) {
  return products.flatMap((product) => {
    const spools = parseSpools(product.spools)
    if (!spools.length) return []
    const need = Math.max(0, Number(computeToBuy(product, productTypes).value) || 0)
    if (need <= 0) return []
    const multiplier = supplierMultiplier(product.supplier, suppliers)
    const priced = spools.map((sp) => ({ ...sp, price: sp.price * multiplier }))
    const range = supplierOrderRange(canonicalSupplier(product.supplier, suppliers), suppliers)
    const maxPrice = range?.max ? convertPrice(range.max, range.currency, preferred, rates) : null
    const priceOf = (sp) => convertPrice(sp.price, product.currency, preferred, rates) ?? sp.price
    const tooDear = maxPrice ? priced.filter((sp) => priceOf(sp) > maxPrice + 0.005) : []
    const plan = planSpools(need, priced.filter((sp) => !tooDear.includes(sp)))
    const cost = plan ? (convertPrice(plan.cost, product.currency, preferred, rates) ?? plan.cost) : 0
    return [{ key: product.id, product, members: [product], need, plan, cost, tooDear, maxPrice }]
  })
}

// Where each ranged supplier's order stands, for the notes under the page
// toolbar (everything still to buy) and in the export panel (just what is
// picked). Items only - shipping isn't part of the range. `extras` are
// [{ supplier, total }] added on top of the lines (the planned spools).
// When a single shipment is short of its minimum, the note names the cheapest
// spool that would lift it into range.
export function rangeNotes(lines, extras, products, { suppliers, rates, preferred }) {
  const totals = new Map()
  for (const l of lines) totals.set(l.supplier, (totals.get(l.supplier) || 0) + (l.total || 0))
  for (const e of extras) totals.set(e.supplier, (totals.get(e.supplier) || 0) + e.total)
  return [...totals]
    .map(([supplier, total]) => {
      const status = orderRangeStatus(supplier, total, suppliers, rates, preferred)
      if (!status) return null
      let hint = ''
      if (status.state === 'below' && status.orders === 1) {
        let cheapest = null
        for (const p of products) {
          if (canonicalSupplier(p.supplier, suppliers).toLowerCase() !== supplier.toLowerCase()) continue
          for (const sp of parseSpools(p.spools)) {
            const listed = sp.price * supplierMultiplier(p.supplier, suppliers)
            const price = convertPrice(listed, p.currency, preferred, rates) ?? listed
            const after = total + price
            if (after < status.min || (status.max && after > status.max)) continue
            if (!cheapest || price < cheapest.price) cheapest = { p, sp, price, after }
          }
        }
        if (cheapest) {
          hint = ` Adding one ${formatMeters(cheapest.sp.meters)} spool of ${cheapest.p.name} (${Math.round(cheapest.price)} ${preferred}, extra stock) would bring it to ${Math.round(cheapest.after)} ${preferred}.`
        }
      }
      return { supplier, status, text: orderRangeText(status, total, preferred) + hint }
    })
    .filter(Boolean)
}

// The order lines as a CSV download, named after what was picked.
export function downloadOrderLines(lines, fileParts) {
  const headers = ['Name', 'SKU', 'Category', 'Price', 'Supplier', 'To buy', 'Total']
  const rows = lines.map((l) => [l.product.name, l.product.sku, l.product.category, l.price, l.supplier, l.toBuy, l.total !== null ? l.total.toFixed(2) : ''])
  const name = ['orders', ...fileParts].join('-').replace(/[\\/:*?"<>|\s]+/g, '-')
  downloadCSV(`${name}.csv`, headers, rows)
}

// Everything above for the Orders page, worked out once per change of the
// products or the team's settings rather than on every keystroke in a form.
export function useOrderPlan(products, { productTypes, suppliers, rates, preferred }) {
  return useMemo(() => {
    const settings = { productTypes, suppliers, rates, preferred }
    const lines = orderLines(products, settings)
    const spoolPlans = spoolPlansFor(products, settings)
    const spoolMemberIds = new Set(spoolPlans.filter((sp) => sp.plan).flatMap((sp) => sp.members.map((m) => m.id)))
    const pageRangeNotes = rangeNotes(
      lines.filter((l) => !spoolMemberIds.has(l.product.id)),
      spoolPlans.filter((sp) => sp.plan).map((sp) => ({ supplier: canonicalSupplier(sp.product.supplier, suppliers), total: sp.cost })),
      products,
      settings
    )
    return { lines, supplierOptions: supplierOptions(lines), spoolPlans, spoolMemberIds, pageRangeNotes }
  }, [products, productTypes, suppliers, rates, preferred])
}
