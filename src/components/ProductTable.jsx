import { useMemo, useState } from 'react'
import DataTable from './DataTable'
import FormPanel from './FormPanel'
import {
  NO_PRODUCT_TYPES,
  NO_SUPPLIERS,
  availableForProduct,
  computeToBuy,
  computeTotalPrice,
  effectivePrice,
  hasCustomData,
  supplierMultiplier,
} from '../lib/calc'
import { convertPrice, DEFAULT_CURRENCY_RATES } from '../lib/currency'
import usePhone from '../lib/usePhone'
import { t } from '../lib/i18n'
import IconButton, { PencilIcon, TrashIcon } from './IconButton'

// The SKU rides in the name cell on a phone (see the Name column), so it has
// no column of its own there - but it is still something you can sort by.
const PHONE_COLUMNS = ['name', 'inStock', 'wanted', 'actions']
const PHONE_SORTS = ['name', 'sku', 'inStock', 'wanted']

const SORT_LABELS = {
  name: 'Name',
  sku: 'SKU',
  category: 'Category',
  price: 'Price',
  currency: 'Currency',
  supplier: 'Supplier',
  inStock: 'In stock',
  wanted: 'Wanted',
  toBuy: 'To buy',
  total: 'Total',
  requestedBy: 'Requested by',
}

// Shared by Inventory and Orders, but the two show different columns:
// Inventory is about what's on the shelf (in stock, wanted), Orders is
// about what needs buying (to buy, total) and doesn't need in
// stock/wanted/currency cluttering it up - see the showX props, all
// default true so a page only has to turn off what it doesn't want. A
// row's total is priced against what's actually still needed
// (`computeToBuy`), not the full wanted count - stock already on hand
// doesn't need buying.
export default function ProductTable({
  products,
  team,
  onEdit,
  onDelete,
  onAccept,
  onDecline,
  showCurrency = true,
  showInStock = true,
  showWanted = true,
  showConsumable = true,
  showToBuy,
  showTotal,
  showRequestedBy,
  usedQuantities,
  emptyMessage = t('No products yet.'),
}) {
  const phone = usePhone()
  const [viewingNotes, setViewingNotes] = useState(null)
  const [viewingData, setViewingData] = useState(null)
  // Click a column header to sort by it: ascending, then descending, then
  // back to the order the page gave. Only reorders - nothing is hidden.
  const [sort, setSort] = useState(null) // { key, dir: 1 | -1 }

  // Existing teams predate preferredCurrency/currencyRates entirely (their
  // team doc has neither field), so this needs the same fallback Settings'
  // CurrenciesSection uses - without it every price here silently falls
  // back to its raw stored currency instead of ever converting.
  const rates = team?.currencyRates || DEFAULT_CURRENCY_RATES
  const preferred = team?.preferredCurrency || 'NIS'
  const productTypes = team?.productTypes || NO_PRODUCT_TYPES
  const suppliers = team?.suppliers || NO_SUPPLIERS

  // A product's type can replace either of these with its own formula,
  // looked up live from productTypes every render (see computeToBuy/
  // computeTotalPrice in calc.js) - falls back to the plain math for every
  // regular product. Computed once per product (not once per cell that
  // needs it) and looked up by id from the cells below.
  const rowValuesById = useMemo(() => {
    const map = new Map()
    for (const p of products) {
      const converted = convertPrice(effectivePrice(p, suppliers), p.currency, preferred, rates)
      const toBuy = computeToBuy(p, productTypes)
      const total = computeTotalPrice(p, productTypes, converted, toBuy.value)
      map.set(p.id, { converted, toBuy, total })
    }
    return map
  }, [products, productTypes, suppliers, rates, preferred])

  // What each sortable column sorts by. Text compares case-insensitively and
  // blanks always go last, whichever direction.
  const sortValues = useMemo(
    () => ({
      name: (p) => p.name,
      sku: (p) => p.sku,
      category: (p) => p.category,
      price: (p) => rowValuesById.get(p.id)?.converted ?? p.price,
      currency: (p) => p.currency,
      supplier: (p) => p.supplier,
      inStock: (p) => p.countInInventory,
      available: (p) => availableForProduct(p, usedQuantities),
      wanted: (p) => p.wantedCount,
      toBuy: (p) => rowValuesById.get(p.id)?.toBuy.value,
      total: (p) => rowValuesById.get(p.id)?.total.value,
      requestedBy: (p) => p.requestedBy,
    }),
    [rowValuesById, usedQuantities]
  )

  const sortedProducts = useMemo(() => {
    if (!sort) return products
    const get = sortValues[sort.key]
    const isBlank = (v) => v === null || v === undefined || v === ''
    return [...products].sort((a, b) => {
      const va = get(a)
      const vb = get(b)
      if (isBlank(va) || isBlank(vb)) return isBlank(va) - isBlank(vb)
      const cmp =
        typeof va === 'number' && typeof vb === 'number'
          ? va - vb
          : String(va).localeCompare(String(vb), undefined, { sensitivity: 'base', numeric: true })
      return cmp * sort.dir
    })
  }, [products, sort, sortValues])

  function toggleSort(key) {
    setSort((current) => {
      if (current?.key !== key) return { key, dir: 1 }
      return current.dir === 1 ? { key, dir: -1 } : null
    })
  }

  const grandTotal = showTotal
    ? products.reduce((sum, p) => sum + (rowValuesById.get(p.id)?.total.value || 0), 0)
    : 0

  const columns = useMemo(() => {
    const cols = [
      {
        key: 'name',
        header: t('Name'),
        sticky: 'left',
        // Higher than the right columns' own default priority (~500), so
        // on a narrow screen the name is the last thing to unfreeze, not
        // the first - a bare 'left' column would otherwise default to
        // exactly the right scale too and could lose to a wide Actions
        // column depending on column count.
        stickyPriority: 2000,
        // minWidth, not width: in table-layout: auto, a plain `width` is
        // only a flexible hint the browser happily shrinks back down to
        // the content's own size once the table's columns don't all fit
        // their specified widths (which is why raising it 3 times did
        // nothing - every actual name was already shorter than it).
        // minWidth is a hard floor - the table scrolls instead of shrinking
        // it, same as Price's own minWidth just below. Paired with
        // maxWidth so a long name still wraps to a couple of lines instead
        // of stretching the column (and everything after it) out further.
        minWidth: 240,
        maxWidth: 340,
        footerCell: () => (showTotal ? <strong>{t('Total')}</strong> : null),
        cell: (p) => {
          const name = p.link ? (
            <a href={p.link} target="_blank" rel="noreferrer">
              {p.name}
            </a>
          ) : (
            p.name
          )
          if (!phone) return name
          // Phone: name on the left, SKU on the same line at the right.
          return (
            <span className="card-title-row">
              <span>{name}</span>
              {p.sku && <span className="card-sku">{p.sku}</span>}
            </span>
          )
        },
      },
      { key: 'sku', header: 'SKU', cell: (p) => p.sku },
      { key: 'category', header: t('Category'), cell: (p) => p.category },
      {
        key: 'price',
        header: t('Price'),
        minWidth: 110,
        cell: (p) => {
          const { converted } = rowValuesById.get(p.id) || {}
          const multiplier = supplierMultiplier(p.supplier, suppliers)
          const paid = effectivePrice(p, suppliers)
          const label = converted !== null ? `${converted.toFixed(2)} ${preferred}` : paid ? `${paid} ${p.currency}` : '—'
          const markup = multiplier !== 1 ? ` ×${multiplier} via ${p.supplier}` : ''
          return (
            <span title={converted !== null || markup ? t('Listed at {price} {currency}{markup}', { price: p.price, currency: p.currency, markup }) : undefined}>
              {label}
            </span>
          )
        },
      },
    ]
    if (showCurrency) cols.push({ key: 'currency', header: t('Currency'), cell: (p) => p.currency })
    cols.push({ key: 'supplier', header: t('Supplier'), cell: (p) => p.supplier })
    if (showInStock || phone)
      cols.push({
        key: 'inStock',
        header: t('In stock'),
        nowrap: true,
        cell: (p) => (
          <>
            {p.countInInventory}
            {p.lentOut > 0 && (
              <span className="badge badge-warn" style={{ marginInlineStart: 6 }} title={t('Lent to another team - see Borrowing')}>
                {p.lentOut} {t('lent out')}
              </span>
            )}
          </>
        ),
      })
    // Stock minus what systems claim and what's lent out - only where the
    // page passes the systems' usedQuantities (Inventory).
    if (usedQuantities)
      cols.push({ key: 'available', header: t('Available'), cell: (p) => availableForProduct(p, usedQuantities) })
    if (showWanted || phone) cols.push({ key: 'wanted', header: t('Wanted'), cell: (p) => p.wantedCount })
    if (showToBuy)
      cols.push({
        key: 'toBuy',
        header: t('To buy'),
        cell: (p) => {
          const { toBuy } = rowValuesById.get(p.id) || {}
          return <span title={toBuy?.error || undefined}>{toBuy?.value !== null ? toBuy.value : '—'}</span>
        },
      })
    if (showTotal)
      cols.push({
        key: 'total',
        header: t('Total'),
        cell: (p) => {
          const { total } = rowValuesById.get(p.id) || {}
          return (
            <span title={total?.error || undefined}>
              {total?.value !== null ? `${total.value.toFixed(2)} ${preferred}` : '—'}
            </span>
          )
        },
        footerCell: () => (
          <strong>
            {grandTotal.toFixed(2)} {preferred}
          </strong>
        ),
      })
    if (showRequestedBy) cols.push({ key: 'requestedBy', header: t('Requested by'), cell: (p) => p.requestedBy })
    if (showConsumable)
      cols.push({
        key: 'consumable',
        header: t('Consumable'),
        align: 'center',
        cell: (p) => (
          <input
            type="checkbox"
            checked={!!p.consumable}
            disabled
            title={t('Consumable - claiming it on a system lowers its real stock. Change it from Edit.')}
          />
        ),
      })
    cols.push({
      key: 'info',
      header: t('Info'),
      cell: (p) => (
        <div className="row-actions">
          {p.notes && (
            <button type="button" className="link-btn" onClick={() => setViewingNotes(p)}>
              {t('Notes')}
            </button>
          )}
          {hasCustomData(p) && (
            <button type="button" className="link-btn" onClick={() => setViewingData(p)}>
              {t('Data')}
            </button>
          )}
        </div>
      ),
    })
    cols.push({
      key: 'actions',
      header: '',
      sticky: 'right',
      nowrap: true,
      cell: (p) => (
        <div className="row-actions">
          {onAccept ? (
            <>
              <button className="link-btn" onClick={() => onAccept(p)}>
                {t('Accept')}
              </button>
              <button className="link-btn danger" onClick={() => onDecline(p)}>
                {t('Decline')}
              </button>
            </>
          ) : (
            <>
              <IconButton icon={PencilIcon} label={t('Edit')} onClick={() => onEdit(p)} />
              <IconButton icon={TrashIcon} label={t('Delete')} onClick={() => onDelete(p)} danger />
            </>
          )}
        </div>
      ),
    })
    // Frozen columns keep their own width and alignment; the rest share the leftover equally, centred.
    // (Phone cards keep their own layout, so they skip this.)
    const spreadOut = (c) => (c.sticky ? c : { align: 'center', ...c, spread: true })
    return (phone ? cols.filter((col) => PHONE_COLUMNS.includes(col.key)) : cols.map(spreadOut)).map((col) =>
      sortValues[col.key]
        ? {
            ...col,
            label: col.header,
            header: () => (
              <button
                type="button"
                className="dt-sort-btn"
                onClick={() => toggleSort(col.key)}
                title={t('Sort by this column')}
                aria-sort={sort?.key === col.key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}
              >
                {col.header}
                <span className="dt-sort-arrow">{sort?.key === col.key ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</span>
              </button>
            ),
          }
        : col
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    phone,
    sort,
    sortValues,
    showCurrency,
    showInStock,
    showWanted,
    showConsumable,
    showToBuy,
    showTotal,
    showRequestedBy,
    usedQuantities,
    rowValuesById,
    grandTotal,
    preferred,
    onAccept,
    onDecline,
    onEdit,
    onDelete,
  ])

  return (
    <>
      {/* Phones show cards, which have no column headers to click - so the
          same sort is offered as a dropdown (hidden on a wider screen). */}
      <label className="sort-picker">
        {t('Sort by')}
        <select
          value={sort ? `${sort.key}:${sort.dir}` : ''}
          onChange={(e) => {
            const [key, dir] = e.target.value.split(':')
            setSort(key ? { key, dir: Number(dir) } : null)
          }}
        >
          <option value="">{t('Default order')}</option>
          {Object.keys(sortValues)
            .filter((key) => !phone || PHONE_SORTS.includes(key))
            .map((key) => (
            <optgroup key={key} label={t(SORT_LABELS[key] || key)}>
              <option value={`${key}:1`}>{t(SORT_LABELS[key] || key)} {t('(low to high)')}</option>
              <option value={`${key}:-1`}>{t(SORT_LABELS[key] || key)} {t('(high to low)')}</option>
            </optgroup>
          ))}
        </select>
      </label>
      <DataTable cards columns={columns} rows={sortedProducts} emptyMessage={emptyMessage} footer={showTotal && !phone} />

      <FormPanel
        open={!!viewingNotes}
        onClose={() => setViewingNotes(null)}
        onSubmit={(e) => {
          e.preventDefault()
          setViewingNotes(null)
        }}
      >
        <h2>{viewingNotes?.name}</h2>
        <p style={{ whiteSpace: 'pre-wrap' }}>{viewingNotes?.notes}</p>
        <div className="form-actions">
          <button type="submit">{t('Close')}</button>
        </div>
      </FormPanel>

      <FormPanel
        open={!!viewingData}
        onClose={() => setViewingData(null)}
        onSubmit={(e) => {
          e.preventDefault()
          setViewingData(null)
        }}
      >
        <h2>
          {viewingData?.name} - {viewingData?.customData?.type}
        </h2>
        <DataTable
          stickyHeader={false}
          style={{ margin: 0 }}
          columns={[
            { key: 'field', header: t('Field'), cell: ([field]) => field },
            { key: 'value', header: t('Value'), cell: ([, value]) => value },
          ]}
          rows={Object.entries(viewingData?.customData || {}).filter(([field]) => field !== 'type')}
          getRowId={([field]) => field}
        />
        <div className="form-actions">
          <button type="submit">{t('Close')}</button>
        </div>
      </FormPanel>
    </>
  )
}
