import { useState } from 'react'
import { DEFAULT_CURRENCY_RATES, convertPrice, fetchUsdRate } from '../../lib/currency'
import { updateTeam } from '../../lib/actions'
import { t } from '../../lib/i18n'
import IconButton, { TrashIcon } from '../../components/IconButton'

// Prices are stored in whatever currency they were entered in and shown
// everywhere converted to whichever one is "preferred" - see convertPrice
// in currency.js. Rates live on the team doc as "units per 1 USD" so
// converting between any two is just going through USD; DEFAULT_CURRENCY_RATES
// covers teams that haven't saved their own yet.
export default function CurrenciesSection({ team }) {
  const rates = team?.currencyRates || DEFAULT_CURRENCY_RATES
  const preferred = team?.preferredCurrency || 'NIS'
  const [newCode, setNewCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function addCurrency() {
    const code = newCode.trim().toUpperCase()
    if (!code || rates[code]) return
    setBusy(true)
    setError('')
    try {
      const rate = await fetchUsdRate(code)
      await updateTeam(team.id, { currencyRates: { ...rates, [code]: rate } })
      setNewCode('')
    } catch {
      setError(t('Couldn\'t look up "{code}" - check the currency code (e.g. EUR, GBP).', { code }))
    } finally {
      setBusy(false)
    }
  }

  async function refreshRates() {
    setBusy(true)
    setError('')
    try {
      const updated = {}
      for (const code of Object.keys(rates)) updated[code] = await fetchUsdRate(code)
      await updateTeam(team.id, { currencyRates: updated })
    } catch {
      setError(t('Couldn\'t refresh rates - try again later.'))
    } finally {
      setBusy(false)
    }
  }

  async function removeCurrency(code) {
    if (code === preferred) {
      alert(t('Can\'t remove the preferred currency - switch to another one first.'))
      return
    }
    const { [code]: _drop, ...rest } = rates
    await updateTeam(team.id, { currencyRates: rest })
  }

  return (
    <div className="settings-section">
      <h2>{t('Currencies')}</h2>
      <p className="muted" style={{ marginBottom: 12 }}>
        {t('Products can be priced in any currency; tables show totals in your preferred one. Rates come from a public service when added or refreshed - not live.')}
      </p>
      <div className="card" style={{ padding: 12, maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <label>
          {t('Preferred currency')}
          <select value={preferred} onChange={(e) => updateTeam(team.id, { preferredCurrency: e.target.value })}>
            {Object.keys(rates).map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </label>
        <table className="data-table" style={{ margin: 0, minWidth: 0 }}>
          <thead>
            <tr>
              <th>{t('Currency')}</th>
              <th>{t('Per 1')} {preferred}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {Object.keys(rates).map((code) => (
              <tr key={code}>
                <td>{code}</td>
                <td>{code === preferred ? 'base' : convertPrice(1, preferred, code, rates).toFixed(4)}</td>
                <td>
                  {code !== preferred && (
                    <IconButton icon={TrashIcon} label={t('Remove')} onClick={() => removeCurrency(code)} danger />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ display: 'flex', gap: 6 }}>
          <input
            value={newCode}
            onChange={(e) => setNewCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addCurrency()
              }
            }}
            placeholder={t('e.g. EUR')}
            style={{ fontSize: 13, padding: '5px 8px', width: 100 }}
          />
          <button type="button" className="secondary" onClick={addCurrency} disabled={busy} style={{ fontSize: 13, padding: '5px 10px' }}>
            {busy ? t('Working…') : t('+ Add currency')}
          </button>
          <button type="button" className="link-btn" onClick={refreshRates} disabled={busy}>
            {t('Refresh rates')}
          </button>
        </div>
        {error && <p className="form-error">{error}</p>}
      </div>
    </div>
  )
}
