import { useEffect, useState } from 'react'
import Chevron from '../../components/Chevron'
import { useProducts } from '../../lib/firestore-hooks'
import { DEFAULT_CURRENCY_RATES } from '../../lib/currency'
import { updateSuppliers } from '../../lib/actions'
import { t } from '../../lib/i18n'
import IconButton, { TrashIcon } from '../../components/IconButton'

function teamToSupplierRows(team) {
  return (team?.suppliers || []).map((s, i) => ({
    key: `${s.name}-${i}`,
    original: s.name,
    name: s.name,
    multiplier: String(s.multiplier ?? 1),
    shipping: s.shipping ? String(s.shipping) : '',
    orderMin: s.orderMin ? String(s.orderMin) : '',
    orderMax: s.orderMax ? String(s.orderMax) : '',
    orderCurrency: s.orderCurrency || 'USD',
  }))
}

// The list the product form's Supplier dropdown offers (team.suppliers,
// [{ name, multiplier }]). Multiplier is what a reseller charges relative to
// the listed price (1.6 = pay 1.6x) - applied automatically to every product
// bought through that supplier (see effectivePrice in calc.js), so the price
// on a product stays the manufacturer's own listed one. Renaming a supplier
// here carries over to its products (see updateSuppliers).
export default function SuppliersSection({ team }) {
  const [rows, setRows] = useState(teamToSupplierRows(team))
  const [input, setInput] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const { data: products } = useProducts(team?.id)
  const currencyCodes = Object.keys(team?.currencyRates || DEFAULT_CURRENCY_RATES)

  // Suppliers typed onto products before this became a list, that the list
  // doesn't have yet in any spelling - each under its most common spelling.
  const unlistedSuppliers = (() => {
    const listed = new Set(rows.map((r) => r.name.trim().toLowerCase()))
    const spellings = new Map()
    for (const p of products) {
      const name = (p.supplier || '').trim()
      const key = name.toLowerCase()
      if (!name || listed.has(key)) continue
      const counts = spellings.get(key) || new Map()
      counts.set(name, (counts.get(name) || 0) + 1)
      spellings.set(key, counts)
    }
    return [...spellings.values()].map((counts) => [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0])
  })()

  function addUnlistedSuppliers() {
    setRows([
      ...rows,
      ...unlistedSuppliers.map((name, i) => ({ key: `new-${Date.now()}-${i}`, original: null, name, multiplier: '1', shipping: '', orderMin: '', orderMax: '', orderCurrency: 'USD' })),
    ])
  }

  useEffect(() => {
    setRows(teamToSupplierRows(team))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team?.id])

  function addSupplier() {
    const trimmed = input.trim()
    if (!trimmed || rows.some((r) => r.name === trimmed)) return
    setRows([...rows, { key: `new-${Date.now()}`, original: null, name: trimmed, multiplier: '1', shipping: '', orderMin: '', orderMax: '', orderCurrency: 'USD' }])
    setInput('')
  }

  function updateRow(key, changes) {
    setRows(rows.map((r) => (r.key === key ? { ...r, ...changes } : r)))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const backwards = rows.find((r) => Number(r.orderMin) > 0 && Number(r.orderMax) > 0 && Number(r.orderMin) > Number(r.orderMax))
    if (backwards) {
      setError(t('{name}: the order range minimum is above its maximum.', { name: backwards.name }))
      return
    }
    setError('')
    setSaving(true)
    setSaved(false)
    const cleanRows = rows.map((r) => ({ ...r, name: r.name.trim() })).filter((r) => r.name)
    // A blank, zero or negative multiplier just means "no markup".
    // Shipping is optional: left off entirely when blank or 0.
    const suppliers = cleanRows.map((r) => ({
      name: r.name,
      multiplier: Number(r.multiplier) > 0 ? Number(r.multiplier) : 1,
      ...(Number(r.shipping) > 0 ? { shipping: Number(r.shipping) } : {}),
      ...(Number(r.orderMin) > 0 ? { orderMin: Number(r.orderMin) } : {}),
      ...(Number(r.orderMax) > 0 ? { orderMax: Number(r.orderMax) } : {}),
      ...(Number(r.orderMin) > 0 || Number(r.orderMax) > 0 ? { orderCurrency: r.orderCurrency || 'USD' } : {}),
    }))
    const renames = {}
    for (const r of cleanRows) {
      if (r.original && r.original !== r.name) renames[r.original] = r.name
    }
    await updateSuppliers(team.id, suppliers, renames)
    setRows(
      suppliers.map((s, i) => ({
        key: `${s.name}-${i}`,
        original: s.name,
        name: s.name,
        multiplier: String(s.multiplier),
        shipping: s.shipping ? String(s.shipping) : '',
        orderMin: s.orderMin ? String(s.orderMin) : '',
        orderMax: s.orderMax ? String(s.orderMax) : '',
        orderCurrency: s.orderCurrency || 'USD',
      }))
    )
    setSaving(false)
    setSaved(true)
  }

  return (
    <div className="settings-section">
      <h2>{t('Suppliers')}</h2>
      <p className="muted" style={{ marginBottom: 12 }}>
        {t('Multiplier is what a supplier charges relative to the listed price (e.g. 1.6 for a reseller) - leave it at 1 for none. Shipping (in {currency}) is added to the dashboard projection. Order range is the items-only total that suits the supplier, in any currency.', { currency: team?.preferredCurrency || 'NIS' })}
      </p>
      <form className="card form-card" onSubmit={handleSubmit} style={{ maxWidth: 520 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rows.length === 0 && <span className="muted">{t('None yet')}</span>}
          {rows.map((r) => (
            <div key={r.key} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                value={r.name}
                onChange={(e) => updateRow(r.key, { name: e.target.value })}
                aria-label={t('Supplier name')}
                style={{ fontSize: 13, padding: '5px 8px', flex: 1, minWidth: 0 }}
              />
              <span className="muted">×</span>
              <input
                type="number"
                min="0"
                step="any"
                value={r.multiplier}
                onChange={(e) => updateRow(r.key, { multiplier: e.target.value })}
                aria-label={t('Price multiplier for {name}', { name: r.name })}
                title={t('Price multiplier')}
                style={{ fontSize: 13, padding: '5px 8px', width: 80 }}
              />
              <input
                type="number"
                min="0"
                step="any"
                value={r.shipping}
                onChange={(e) => updateRow(r.key, { shipping: e.target.value })}
                placeholder={t('Shipping')}
                aria-label={t('Shipping per order for {name}', { name: r.name })}
                title={t('Shipping per order (optional)')}
                style={{ fontSize: 13, padding: '5px 8px', width: 90 }}
              />
              <IconButton icon={TrashIcon} label={t('Remove {name}', { name: r.name })} onClick={() => setRows(rows.filter((x) => x.key !== r.key))} danger />
            </div>
            <button
              type="button"
              className="link-btn"
              style={{ fontSize: 13, alignSelf: 'flex-start', paddingInlineStart: 4 }}
              aria-expanded={!!r.showRange}
              onClick={() => updateRow(r.key, { showRange: !r.showRange })}
            >
              <Chevron open={!!r.showRange} /> {t('Order range')}
              {!r.showRange && (r.orderMin || r.orderMax) ? ` · ${r.orderMin || 0}-${r.orderMax || '∞'} ${r.orderCurrency}` : ''}
            </button>
            {r.showRange && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', paddingInlineStart: 4 }}>
              <input
                type="number"
                min="0"
                step="any"
                value={r.orderMin}
                onChange={(e) => updateRow(r.key, { orderMin: e.target.value })}
                placeholder={t('Min')}
                aria-label={t('Order minimum for {name}', { name: r.name })}
                style={{ fontSize: 13, padding: '5px 8px', width: 80 }}
              />
              <span className="muted">-</span>
              <input
                type="number"
                min="0"
                step="any"
                value={r.orderMax}
                onChange={(e) => updateRow(r.key, { orderMax: e.target.value })}
                placeholder={t('Max')}
                aria-label={t('Order maximum for {name}', { name: r.name })}
                style={{ fontSize: 13, padding: '5px 8px', width: 80 }}
              />
              <select
                value={r.orderCurrency}
                onChange={(e) => updateRow(r.key, { orderCurrency: e.target.value })}
                aria-label={t('Order range currency for {name}', { name: r.name })}
                style={{ fontSize: 13, padding: '5px 8px', width: 80 }}
              >
                {currencyCodes.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            )}
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addSupplier()
              }
            }}
            placeholder={t('e.g. Saad Robot')}
            style={{ fontSize: 13, padding: '5px 8px' }}
          />
          <button type="button" className="secondary" onClick={addSupplier} style={{ fontSize: 13, padding: '5px 10px' }}>
            {t('Add')}
          </button>
        </div>
        {unlistedSuppliers.length > 0 && (
          <p className="muted" style={{ margin: '8px 0 0', fontSize: 13 }}>
            {t('Products also use')} {unlistedSuppliers.join(', ')}.{' '}
            <button type="button" className="link-btn" onClick={addUnlistedSuppliers}>
              {unlistedSuppliers.length === 1 ? t('Add it to the list') : t('Add them to the list')}
            </button>
          </p>
        )}
        <div className="form-actions" style={{ marginTop: 10 }}>
          {error && <span className="form-error">{error}</span>}
          {saved && <span className="muted">{t('Saved.')}</span>}
          <button type="submit" disabled={saving}>
            {saving ? t('Saving…') : t('Save')}
          </button>
        </div>
      </form>
    </div>
  )
}
