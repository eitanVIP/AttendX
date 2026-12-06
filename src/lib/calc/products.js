import { convertPrice } from '../currency'
import { evaluateFormula } from '../formula'

// Students used to hold a single `division`/`subdivision` pair; they now
// hold `divisions: string[]` plus `subdivisions: { [division]: string[] }`.
// Docs written before that change are reshaped here on read (see
// useStudents), so nothing downstream ever sees the old fields, and they're
// cleared off the doc the next time it's edited (see updateStudent).
// A stable reference for "this team has no product types (yet)" - callers
// that feed team?.productTypes into a useMemo/useEffect dependency need one
// fixed array rather than a fresh `[]` literal every render, or the hook
// would never actually skip recomputing.
export const NO_PRODUCT_TYPES = []

// Same reason, for team?.subcategories ({ category: [names] }).
export const NO_SUBCATEGORIES = {}

// And for team?.suppliers ([{ name, multiplier }], see SuppliersSection).
export const NO_SUPPLIERS = []

// Some products can't be bought from their maker directly (WCP, VEX, CTRE,
// SDS...) and go through a reseller who charges a multiple of the listed
// price. A supplier's `multiplier` is that factor (1.6 = pay 1.6x the listed
// price); a product's stored `price` stays the listed one, and everything
// that totals up money goes through effectivePrice below instead. A blank
// supplier, one that was never set up in Settings, or one removed since
// (the product keeps its old name as plain text) just has no multiplier.
export function supplierMultiplier(supplierName, suppliers) {
  if (!supplierName) return 1
  // Case/space-insensitive: the supplier used to be free text, so existing
  // products have "Saad Robot", "saad robot" and "Saad robot" for the same one.
  const wanted = supplierName.trim().toLowerCase()
  const match = (suppliers || NO_SUPPLIERS).find((s) => s.name.trim().toLowerCase() === wanted)
  const multiplier = Number(match?.multiplier)
  return multiplier > 0 ? multiplier : 1
}

// The list's own spelling of a supplier name ("saad robot" -> "Saad robot"),
// or the name as typed when it isn't on the list. '' stays ''.
export function canonicalSupplier(name, suppliers) {
  const trimmed = (name || '').trim()
  if (!trimmed) return ''
  const wanted = trimmed.toLowerCase()
  return (suppliers || NO_SUPPLIERS).find((s) => s.name.trim().toLowerCase() === wanted)?.name ?? trimmed
}

// A supplier's expected shipping per order (team.suppliers[].shipping, in
// the team's preferred currency) - 0 when none is set.
export function supplierShipping(name, suppliers) {
  const wanted = (name || '').trim().toLowerCase()
  const match = wanted && (suppliers || NO_SUPPLIERS).find((s) => s.name.trim().toLowerCase() === wanted)
  return Number(match?.shipping) > 0 ? Number(match.shipping) : 0
}

// The price actually paid for one unit, still in the product's own currency.
export function effectivePrice(product, suppliers) {
  return (product.price || 0) * supplierMultiplier(product.supplier, suppliers)
}

// Inventory and Orders are two views of the same teams/{teamId}/products
// collection - adding a product from either page just leaves the other
// count at 0 rather than creating a second, unlinked doc, so there's no way
// for the two pages to disagree about what "this product" refers to.
export const DEFAULT_PRODUCT = {
  name: '',
  sku: '',
  countInInventory: 0,
  wantedCount: 0,
  category: '',
  // Optional - one of team.subcategories[category] (see CategoriesSection in
  // Settings). Blank means "just the category", same as before subcategories
  // existed, so older products need no migration.
  subcategory: '',
  price: 0,
  currency: 'NIS',
  supplier: '',
  link: '',
  notes: '',
  customData: {},
  // Whether claiming this product on a system actually consumes it (glue,
  // zip ties, sheet stock) rather than merely reserving it while it's
  // still physically in the bin (a motor, a sensor) - see
  // isConsumableProduct below. Per product, not per category: two products
  // in the same category can behave differently (a "Fasteners" category
  // might have both reusable bins of standard screws and a one-off custom
  // batch that's genuinely used up).
  consumable: false,
}

export function normalizeProduct(raw) {
  return { ...DEFAULT_PRODUCT, ...raw }
}

// How many more need to be bought to cover what's wanted - never negative
// (having more in stock than wanted isn't a shortfall). Stock/wanted can be
// fractional (e.g. metres of sheet stock), but you can only ever order whole
// units, so this always rounds up to the nearest one.
export function toBuyCount(product) {
  return Math.ceil(Math.max((product.wantedCount || 0) - (product.countInInventory || 0), 0))
}

// What a formula (see formula.js) can reference by name - lowercase
// built-ins plus `custom.<field>` for the product's own custom fields. The
// type name itself is stripped out of `custom` so a formula can't see it
// as if it were one of its own fields.
function formulaScope(product, extra) {
  const { type: _type, ...custom } = product.customData || {}
  return {
    sku: product.sku,
    price: product.price,
    stock: product.countInInventory,
    wanted: product.wantedCount,
    custom,
    ...extra,
  }
}

// Looks up the CURRENT type definition by name every time, rather than
// copying its formula onto the product when the product was created -
// editing a type's formula in Settings is meant to change how every
// product of that type computes immediately, not just new ones. A product
// whose type was since renamed or deleted just finds no match and falls
// back to the plain math below, same as a product with no type at all.
function productType(product, productTypes) {
  const name = product.customData?.type
  return name ? productTypes?.find((t) => t.name === name) : undefined
}

// A product's type can replace the plain "wanted minus in stock" math with
// its own formula. Falls back to the default the moment there's no
// formula, and a broken formula reports an error rather than breaking the
// table. Whichever source it comes from, to-buy is always a whole number
// you can actually order - rounded up, same as the default math.
export function computeToBuy(product, productTypes) {
  const formula = productType(product, productTypes)?.toBuyFormula
  if (!formula) return { value: toBuyCount(product), error: null }
  const result = evaluateFormula(formula, formulaScope(product))
  return result.value === null ? result : { ...result, value: Math.ceil(result.value) }
}

// Some things are bought in packs (screws in bags of 50): Orders' to-buy and
// a logged purchase's quantity count packs, but stock counts single units.
// A product type can name one of its fields as the pack size
// (`packSizeField`, set in Settings); this is that field's value for one
// product, or 1 when the type has none or the value isn't a positive number.
export function unitsPerPurchase(product, productTypes) {
  const field = productType(product, productTypes)?.packSizeField
  const size = field ? parseFloat(product.customData?.[field]) : NaN
  return size > 0 ? size : 1
}

// `convertedPrice` is the price already converted to the team's preferred
// currency (what the table actually shows) - `price` stays the product's
// own raw stored value in both formulas, for consistency with the to-buy
// formula's `price`.
export function computeTotalPrice(product, productTypes, convertedPrice, toBuy) {
  const formula = productType(product, productTypes)?.totalPriceFormula
  if (!formula) return { value: convertedPrice !== null && toBuy !== null ? convertedPrice * toBuy : null, error: null }
  return evaluateFormula(formula, formulaScope(product, { tobuy: toBuy ?? NaN, convertedprice: convertedPrice ?? NaN }))
}

// A product's spool sizes as typed on its form, "7.6 m = 54, 15.2 m = 104":
// a length in meters and what that spool costs (in the product's currency).
// Anything that doesn't read as a length and a price is skipped.
export function parseSpools(text) {
  return String(text || '')
    .split(/[,;\n]/)
    .map((part) => part.match(/^\s*(\d+(?:\.\d+)?)\s*m?\s*[=:@]?\s*(\d+(?:\.\d+)?)\s*$/i))
    .filter(Boolean)
    .map((m) => ({ meters: Number(m[1]), price: Number(m[2]) }))
    .filter((s) => s.meters > 0)
}

// Wire (or anything else sold in set lengths) that is bought in spools of
// several fixed lengths, each with its own price. `spools` is
// [{ meters, price }] - price is for the whole spool (see parseSpools). Finds the cheapest combination of spools that
// covers `need` meters (more spools than needed only if it's cheaper, e.g. one
// 50 m spool beating three 15 m ones; ties go to fewer spools). Returns
// { counts: [{ meters, price, count }], meters, cost } or null when nothing is
// needed or there are no usable spools.
//
// Lengths are counted in whole hundredths of a meter (coarser for a huge
// need, to keep the table small) and the table holds the cheapest way to
// reach each length, so the work grows with the need, not with how many
// spools could be bought.
export function planSpools(need, spools) {
  const options = (spools || [])
    .map((s) => ({ meters: Number(s.meters), price: Number(s.price) }))
    .filter((s) => s.meters > 0 && s.price >= 0)
    .sort((a, b) => b.meters - a.meters)
  if (!(need > 0) || need > 1e6 || options.length === 0) return null

  const scale = need * 100 <= 400000 ? 100 : Math.max(1, Math.floor(400000 / need))
  const sizes = options.map((o) => Math.max(1, Math.floor(o.meters * scale + 1e-6)))
  const target = Math.ceil(need * scale - 1e-6)
  const cost = new Float64Array(target + 1).fill(Infinity)
  const spoolsUsed = new Int32Array(target + 1)
  const from = new Int32Array(target + 1).fill(-1)
  const via = new Int16Array(target + 1)
  cost[0] = 0
  for (let j = 0; j < target; j++) {
    if (cost[j] === Infinity) continue
    for (let i = 0; i < options.length; i++) {
      const next = Math.min(target, j + sizes[i])
      const c = cost[j] + options[i].price
      const n = spoolsUsed[j] + 1
      if (c < cost[next] - 1e-9 || (Math.abs(c - cost[next]) <= 1e-9 && n < spoolsUsed[next])) {
        cost[next] = c
        spoolsUsed[next] = n
        from[next] = j
        via[next] = i
      }
    }
  }
  if (cost[target] === Infinity) return null

  const counts = options.map(() => 0)
  for (let j = target; j > 0; j = from[j]) counts[via[j]]++
  return {
    counts: options.map((o, i) => ({ ...o, count: counts[i] })).filter((c) => c.count > 0),
    meters: Math.round(options.reduce((sum, o, i) => sum + o.meters * counts[i], 0) * 1e6) / 1e6,
    cost: cost[target],
  }
}

export const formatMeters = (m) => `${Math.round(m * 10) / 10} m`

// Trim/case/space-insensitive, so "NEO Motor" and "neo   motor" are caught
// as the same product name.
export function normalizeProductName(name) {
  return (name || '').trim().toLowerCase().replace(/\s+/g, '')
}

export function findDuplicateProduct(products, name, excludeId) {
  const target = normalizeProductName(name)
  if (!target) return null
  return products.find((p) => p.id !== excludeId && normalizeProductName(p.name) === target) || null
}

// A product only carries a customData.type when it was created as one of
// Settings' custom product types (e.g. "Aluminum sheet") - a plain product
// never gets a type key written at all, so this alone tells the two apart.
export function hasCustomData(product) {
  return !!product.customData?.type
}

// Free-text search across every field a search box could plausibly mean by
// "this product" - not just the name. customData is deliberately left out:
// its fields vary per product type, so there's no fixed set to search.
const PRODUCT_SEARCH_FIELDS = ['name', 'sku', 'category', 'subcategory', 'supplier', 'currency', 'notes', 'link']

// `rates`/`preferred` (the team's currency settings) are optional so this
// still works with no conversion info at all - but when given, the price
// searched is the one actually shown in the table (converted, 2 decimals),
// not the raw stored value, so "166" finds a product priced at $45 once
// that's showing as 166.50 NIS - not before.
export function productMatchesSearch(product, query, { rates, preferred } = {}) {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const converted = rates && preferred ? convertPrice(product.price, product.currency, preferred, rates) : null
  const price = converted !== null ? converted.toFixed(2) : product.price
  const numeric = [price, product.countInInventory, product.wantedCount]
  const text = PRODUCT_SEARCH_FIELDS.map((f) => product[f])
  return [...text, ...numeric].some((v) => v != null && String(v).toLowerCase().includes(q))
}
