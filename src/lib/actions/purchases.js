import { collection, doc, increment, updateDoc, writeBatch } from 'firebase/firestore'
import { db } from '../../firebase'
import { purchasedUnits, todayISO } from '../calc'
import { commitAll, logChange, logEntry } from './core'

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
