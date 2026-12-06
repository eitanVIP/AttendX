import { useEffect, useState } from 'react'
import { updateTeam } from '../../lib/actions'
import { t } from '../../lib/i18n'

// One total budget for the whole team, in the preferred currency. How it's
// being split across categories isn't entered anywhere - the dashboard works
// that out from the Orders tab (bought + still to buy) and shows whether the
// total still fits under this number.
export default function BudgetSection({ team }) {
  const [value, setValue] = useState(String(team?.totalBudget || ''))
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const preferred = team?.preferredCurrency || 'NIS'

  useEffect(() => {
    setValue(String(team?.totalBudget || ''))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team?.id])

  async function handleSubmit(e) {
    e.preventDefault()
    setSaving(true)
    setSaved(false)
    // Blank or 0 just means "no budget set".
    await updateTeam(team.id, { totalBudget: Math.max(0, Number(value) || 0) })
    setSaving(false)
    setSaved(true)
  }

  return (
    <div className="settings-section">
      <h2>{t('Budget')}</h2>
      <p className="muted" style={{ marginBottom: 12 }}>
        {t("The most the team plans to spend, in {currency}. The dashboard warns when what's bought plus what's still to buy goes over it.", { currency: preferred })}
      </p>
      <form className="card form-card" onSubmit={handleSubmit} style={{ maxWidth: 520 }}>
        <label>
          {t('Total budget ({currency})', { currency: preferred })}
          <input
            type="number"
            min="0"
            step="any"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={t('No budget set')}
          />
        </label>
        <div className="form-actions" style={{ marginTop: 10 }}>
          {saved && <span className="muted">{t('Saved.')}</span>}
          <button type="submit" disabled={saving}>
            {saving ? t('Saving…') : t('Save')}
          </button>
        </div>
      </form>
    </div>
  )
}
