import { useState } from 'react'
import FormPanel from './FormPanel'
import { downloadOrderLines, rangeNotes } from '../lib/orderPlanning'
import { t } from '../lib/i18n'

const toggled = (list, value) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value])

// Orders' "Export CSV" panel: what still needs buying, narrowed by the
// categories and suppliers picked here (none picked = all of them). Orders
// remounts it (a new `key`) each time it opens, so it starts from
// `initialCategories` - the category Orders is filtered to, if any.
export default function OrderExportPanel({ open, onClose, lines, supplierOptions, categories, initialCategories, products, settings }) {
  const [exportCategories, setExportCategories] = useState(initialCategories)
  const [exportSuppliers, setExportSuppliers] = useState([])

  const selection = lines.filter(
    (l) =>
      (exportCategories.length === 0 || exportCategories.includes(l.product.category)) &&
      (exportSuppliers.length === 0 || exportSuppliers.includes(l.supplierKey))
  )
  const stats = {
    count: selection.length,
    total: selection.reduce((sum, l) => sum + (l.total || 0), 0),
    missingPrice: selection.filter((l) => l.missingPrice).length,
    missingSupplier: selection.filter((l) => !l.supplierKey).length,
  }
  const notes = open ? rangeNotes(selection, [], products, settings) : []
  const optionLabel = (key) => supplierOptions.find((o) => o.key === key)?.label ?? key

  function handleExport(e) {
    e.preventDefault()
    if (selection.length === 0) return
    downloadOrderLines(selection, [...exportCategories, ...exportSuppliers.map(optionLabel)])
    onClose()
  }

  // One file per supplier, spaced out a little so the browser doesn't treat the
  // burst of downloads as spam and block all but the first.
  function handleExportPerSupplier() {
    const groups = new Map()
    for (const line of selection) {
      if (!groups.has(line.supplierKey)) groups.set(line.supplierKey, [])
      groups.get(line.supplierKey).push(line)
    }
    ;[...groups].forEach(([key, group], i) => {
      setTimeout(() => downloadOrderLines(group, [key ? optionLabel(key) : 'no-supplier']), i * 400)
    })
    onClose()
  }

  return (
    <FormPanel open={open} onClose={onClose} onSubmit={handleExport}>
      <h2>{t('Export CSV')}</h2>
      <p className="muted" style={{ marginTop: -8 }}>
        {t('Products that still need buying. Pick categories and/or suppliers to narrow the file; leave a group empty to include all of it.')}
      </p>
      <div className="form-grid">
        <div className="span-2">
          <strong>{t('Categories')}</strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                className={`chip ${exportCategories.includes(c) ? 'active' : ''}`}
                onClick={() => setExportCategories(toggled(exportCategories, c))}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
        <div className="span-2">
          <strong>{t('Suppliers')}</strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
            {supplierOptions.map((o) => (
              <button
                key={o.key}
                type="button"
                className={`chip ${exportSuppliers.includes(o.key) ? 'active' : ''}`}
                onClick={() => setExportSuppliers(toggled(exportSuppliers, o.key))}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <p className="span-2" style={{ margin: 0 }}>
          <strong>{stats.count}</strong> {stats.count === 1 ? t('item') : t('items')}{t(', total')}{' '}
          <strong>{stats.total.toFixed(2)}</strong> {settings.preferred}
        </p>
        {notes.map((n) => (
          <p
            key={n.supplier}
            className="span-2"
            style={{ margin: 0, color: n.status.state === 'in' ? undefined : 'var(--danger)' }}
          >
            <strong>{n.supplier}</strong>: {n.text}
          </p>
        ))}
        {(stats.missingPrice > 0 || stats.missingSupplier > 0) && (
          <p className="muted span-2" style={{ margin: 0 }}>
            {t('Needs attention:')} {stats.missingPrice} {t('without a price (blank Total, not in the total above),')}{' '}
            {stats.missingSupplier} {t('without a supplier.')}
          </p>
        )}
      </div>
      <div className="form-actions">
        <button type="button" className="secondary" onClick={onClose}>
          {t('Cancel')}
        </button>
        <button type="button" className="secondary" disabled={stats.count === 0} onClick={handleExportPerSupplier}>
          {t('One file per supplier')}
        </button>
        <button type="submit" disabled={stats.count === 0}>
          {t('Export')}
        </button>
      </div>
    </FormPanel>
  )
}
