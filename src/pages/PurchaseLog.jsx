import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import FormPanel from '../components/FormPanel'
import DataTable from '../components/DataTable'
import { usePurchases } from '../lib/firestore-hooks'
import { formatDate, formatPurchasedQuantity, purchasedUnits, todayISO, totalSpent } from '../lib/calc'
import { convertPrice, DEFAULT_CURRENCY_RATES } from '../lib/currency'
import { logFakePurchase, revertPurchase } from '../lib/actions'
import { t } from '../lib/i18n'
import IconButton, { TrashIcon } from '../components/IconButton'

const emptyForm = { productName: '', category: '', quantity: '1', unitPrice: '', currency: 'NIS', date: '', supplier: '' }

// Every purchase ever logged (see logCart/logFakePurchase in actions.js)
// - not just what's currently visible in Orders' own Bought table, which
// hides dismissed rows and whatever the category filter excludes. Dismissed
// purchases still count toward spend (dismissing only hides a row on
// Orders), so they still show here. "Remove" is revertPurchase - it deletes
// the record and, for a real product, gives back the stock it added.
export default function PurchaseLog() {
  const { team } = useAuth()
  const { data: purchases, loading } = usePurchases(team?.id)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(emptyForm)
  // The same form does three jobs: 'expense' (a manual expense), 'discount'
  // (money taken off an order - one amount, stored as a negative expense) and
  // 'shipping' (shipping paid on an order). The latter two are tied to a
  // supplier so the dashboard can total them per supplier.
  const [kind, setKind] = useState('expense')
  const isDiscount = kind === 'discount'
  const isShipping = kind === 'shipping'

  const categories = team?.categories || []
  const suppliers = team?.suppliers || []
  const rates = team?.currencyRates || DEFAULT_CURRENCY_RATES
  const preferred = team?.preferredCurrency || 'NIS'
  const currencyCodes = Object.keys(rates)

  const total = useMemo(() => totalSpent(purchases, rates, preferred), [purchases, rates, preferred])

  function openForm(nextKind) {
    setKind(nextKind)
    setForm({ ...emptyForm, currency: preferred, date: todayISO() })
    setShowForm(true)
  }

  function handleSubmit(e) {
    e.preventDefault()
    const amount = Math.abs(Number(form.unitPrice) || 0)
    if (isDiscount || isShipping) {
      const label = isDiscount ? 'Discount' : 'Shipping'
      logFakePurchase(team.id, {
        productName: form.productName.trim() || (form.supplier ? `${label} from ${form.supplier}` : label),
        category: form.category,
        supplier: form.supplier,
        quantity: 1,
        unitPrice: isDiscount ? -amount : amount,
        currency: form.currency,
        date: form.date || todayISO(),
        discount: isDiscount,
        shipping: isShipping,
      })
    } else {
      logFakePurchase(team.id, {
        productName: form.productName.trim(),
        category: form.category,
        supplier: form.supplier,
        quantity: Math.max(1, Math.round(Number(form.quantity) || 1)),
        unitPrice: amount,
        currency: form.currency,
        date: form.date || todayISO(),
      })
    }
    setShowForm(false)
  }

  async function handleRemove(purchase) {
    const message = purchase.productId
      ? t('Remove this purchase? {units} × {name} will come back out of stock.', { units: purchasedUnits(purchase), name: purchase.productName })
      : t("Remove this entry? It'll come off the total paid below.")
    if (!confirm(message)) return
    await revertPurchase(team.id, purchase)
  }

  if (loading) return <div className="page-loading">{t('Loading bought items…')}</div>

  return (
    <div className="page">
      <Link to="/orders" className="back-link">
        {t('← Orders')}
      </Link>
      <div className="page-header">
        <div>
          <h1>{t('Bought items')}</h1>
          <p className="muted" style={{ marginTop: -12 }}>
            {t('Every logged purchase and manual expense, including ones dismissed from Orders\' Bought table - dismissing only hides a row there, the money still counts here and on the dashboard.')}
          </p>
        </div>
        <div className="page-header-actions">
          <button className="secondary" onClick={() => openForm('shipping')}>
            {t('+ Add shipping')}
          </button>
          <button className="secondary" onClick={() => openForm('discount')}>
            {t('+ Add a discount')}
          </button>
          <button onClick={() => openForm('expense')}>{t('+ Add a manual expense')}</button>
        </div>
      </div>

      <div className="stat-cards">
        <div className="card stat-card">
          <span className="stat-label">{t('Total paid')}</span>
          <span className="stat-value">
            {total.toFixed(2)} {preferred}
          </span>
          <span className="muted">
            {purchases.length === 1 ? t('1 entry') : t('{n} entries', { n: purchases.length })}
          </span>
        </div>
      </div>

      <FormPanel open={showForm} onClose={() => setShowForm(false)} onSubmit={handleSubmit}>
        <h2>{isDiscount ? t('Add a discount') : isShipping ? t('Add shipping') : t('Add a manual expense')}</h2>
        <p className="muted" style={{ marginTop: -8 }}>
          {isShipping
            ? t('Shipping paid on an order - pick the supplier it came from so the dashboard can show what each supplier really costs. It adds to the total paid here and on the dashboard.')
            : isDiscount
            ? t('For money taken off an order you already logged at full price - e.g. an order that came to 2575 but you paid 2000: enter 575. It comes off the total paid here and on the dashboard (and off the category you pick), without changing any product.')
            : t('For money spent on something that isn\'t a real product and doesn\'t need to become one - it won\'t touch Inventory or Orders, it only adds to the total paid here and on the dashboard.')}
        </p>
        <div className="form-grid">
          {(isDiscount || isShipping) && (
            <label>
              {t('From supplier (optional)')}
              <select value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })}>
                <option value="">—</option>
                {suppliers.map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className={isDiscount || isShipping ? undefined : 'span-2'}>
            {isDiscount || isShipping ? t('Description (optional)') : t('What for')}
            <input
              value={form.productName}
              onChange={(e) => setForm({ ...form, productName: e.target.value })}
              placeholder={
                isDiscount || isShipping
                  ? form.supplier
                    ? t('{v1} from {supplier}', { v1: isDiscount ? 'Discount' : 'Shipping', supplier: form.supplier })
                    : isDiscount
                      ? t('e.g. Discount on the screws order')
                      : t('e.g. Shipping on the screws order')
                  : t('e.g. Competition registration fee')
              }
              required={kind === 'expense'}
            />
          </label>
          <label>
            {t('Category (optional)')}
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="">{t('Uncategorized')}</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('Date')}
            <input
              type="date"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              required
            />
          </label>
          {kind === 'expense' && (
            <label>
              {t('Quantity')}
              <input
                type="number"
                min="1"
                step="1"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                required
              />
            </label>
          )}
          <label>
            {isDiscount ? t('Discount amount') : isShipping ? t('Shipping cost') : t('Unit price')}
            <input
              type="number"
              min="0"
              step="any"
              value={form.unitPrice}
              onChange={(e) => setForm({ ...form, unitPrice: e.target.value })}
              required
            />
          </label>
          <label>
            {t('Currency')}
            <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
              {currencyCodes.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="form-actions">
          <button type="button" className="secondary" onClick={() => setShowForm(false)}>
            {t('Cancel')}
          </button>
          <button type="submit">{t('Add')}</button>
        </div>
      </FormPanel>

      <DataTable cards
        columns={[
          { key: 'date', header: t('Date'), nowrap: true, cell: (p) => formatDate(p.date) },
          {
            key: 'item',
            header: t('Item'),
            sticky: 'left',
            cell: (p) => (
              <>
                {p.productName}
                {!p.productId && <span className="muted"> ({p.discount ? 'discount' : p.shipping ? 'shipping' : 'manual'})</span>}
              </>
            ),
          },
          { key: 'category', header: t('Category'), cellClassName: 'muted', cell: (p) => p.category || 'Uncategorized' },
          { key: 'quantity', header: t('Quantity'), cell: (p) => formatPurchasedQuantity(p) },
          {
            key: 'cost',
            header: t('Cost'),
            cell: (p) => {
              const converted = convertPrice(p.unitPrice, p.currency, preferred, rates)
              const cost = converted !== null ? converted * p.quantity : null
              return cost !== null ? `${cost.toFixed(2)} ${preferred}` : '—'
            },
          },
          {
            key: 'actions',
            header: '',
            sticky: 'right',
            cell: (p) => (
              <IconButton icon={TrashIcon} label={t('Remove')} onClick={() => handleRemove(p)} danger />
            ),
          },
        ]}
        rows={purchases}
        emptyMessage={t('Nothing logged yet.')}
      />
    </div>
  )
}
