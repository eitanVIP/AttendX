import { useEffect, useState } from 'react'
import { formatDate, weekStartISO } from '../../lib/calc'
import { updateAttendancePlans } from '../../lib/actions'
import { t } from '../../lib/i18n'
import IconButton, { TrashIcon } from '../../components/IconButton'

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

// Attendance plans ([{ name, perWeek }], the first is the default for
// students who haven't been given one): how many meetings a week each kind of
// student has committed to. With none set up, attendance counts every meeting
// as before. See studentPlanAttendance in calc.js for how a week is judged.
export default function AttendancePlansSection({ team }) {
  const toRows = (tx) =>
    (tx?.attendancePlans || []).map((p, i) => ({ key: `${p.name}-${i}`, original: p.name, name: p.name, perWeek: String(p.perWeek) }))
  const [rows, setRows] = useState(toRows(team))
  const [weekStartsOn, setWeekStartsOn] = useState(String(team?.weekStartsOn ?? 0))
  const [flagWeeks, setFlagWeeks] = useState(String(team?.attendanceFlagWeeks ?? 4))
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [skipped, setSkipped] = useState(team?.skippedWeeks || [])
  const [skipDate, setSkipDate] = useState('')
  const [skipLabel, setSkipLabel] = useState('')

  useEffect(() => {
    setSkipped(team?.skippedWeeks || [])
    setRows(toRows(team))
    setWeekStartsOn(String(team?.weekStartsOn ?? 0))
    setFlagWeeks(String(team?.attendanceFlagWeeks ?? 4))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team?.id])

  function updateRow(key, changes) {
    setRows(rows.map((r) => (r.key === key ? { ...r, ...changes } : r)))
  }

  function addRow() {
    setRows([...rows, { key: `new-${Date.now()}`, original: null, name: '', perWeek: '1' }])
  }

  function useStarterPlans() {
    setRows([
      { key: 'new-a', original: null, name: 'Plan A', perWeek: '3' },
      { key: 'new-b', original: null, name: 'Plan B', perWeek: '1' },
    ])
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const clean = rows
      .map((r) => ({ ...r, name: r.name.trim() }))
      .filter((r) => r.name)
      .filter((r, i, all) => all.findIndex((x) => x.name === r.name) === i)
    const plans = clean.map((r) => ({ name: r.name, perWeek: Math.max(1, Math.round(Number(r.perWeek) || 1)) }))
    const renames = {}
    for (const r of clean) {
      if (r.original && r.original !== r.name) renames[r.original] = r.name
    }
    // A plan that's gone (not just renamed) sends its students to the first plan.
    const removed = rows
      .map((r) => r.original)
      .filter(Boolean)
      .concat((team?.attendancePlans || []).map((p) => p.name))
      .filter((name, i, all) => all.indexOf(name) === i)
      .filter((name) => !plans.some((p) => p.name === name) && !(name in renames))
    if (removed.length > 0 && plans.length > 0) {
      const ok = confirm(t('Removing {v1}: students on it will move to {name}. Save anyway?', { v1: removed.join(', '), name: plans[0].name }))
      if (!ok) return
    }
    setSaving(true)
    setSaved(false)
    setError('')
    const settings = {
      attendancePlans: plans,
      weekStartsOn: Number(weekStartsOn) || 0,
      attendanceFlagWeeks: Math.max(1, Math.round(Number(flagWeeks) || 4)),
      skippedWeeks: skipped,
    }
    try {
      await updateAttendancePlans(team.id, settings, renames)
      setRows(plans.map((p, i) => ({ key: `${p.name}-${i}`, original: p.name, name: p.name, perWeek: String(p.perWeek) })))
      setSaved(true)
    } catch {
      setError(t('Couldn\'t save - try again.'))
    }
    setSaving(false)
  }

  return (
    <div className="settings-section">
      <h2>{t('Attendance plans')}</h2>
      <p className="muted" style={{ marginBottom: 12 }}>
        {t('How many meetings a week each kind of student commits to (e.g. Plan A 3, Plan B 1). Give each student a plan on the Students page; the first is the default. Attendance is judged per week against the plan. Leave empty to count every meeting.')}
      </p>
      <form className="card form-card" onSubmit={handleSubmit} style={{ maxWidth: 520 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rows.length === 0 && (
            <span className="muted">
              {t('No plans - attendance counts every meeting.')}{' '}
              <button type="button" className="link-btn" onClick={useStarterPlans}>
                {t('Start with Plan A (3 a week) and Plan B (1 a week)')}
              </button>
            </span>
          )}
          {rows.map((r, i) => (
            <div key={r.key} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                value={r.name}
                onChange={(e) => updateRow(r.key, { name: e.target.value })}
                placeholder={t('Plan name')}
                aria-label={t('Plan name')}
                style={{ fontSize: 13, padding: '5px 8px', flex: 1, minWidth: 0 }}
              />
              <input
                type="number"
                min="1"
                step="1"
                value={r.perWeek}
                onChange={(e) => updateRow(r.key, { perWeek: e.target.value })}
                aria-label={t('Meetings a week for {v1}', { v1: r.name || 'plan' })}
                style={{ fontSize: 13, padding: '5px 8px', width: 70 }}
              />
              <span className="muted">{t('a week')}{i === 0 ? t(' · default') : ''}</span>
              <IconButton icon={TrashIcon} label={t('Remove {v1}', { v1: r.name || 'plan' })} onClick={() => setRows(rows.filter((x) => x.key !== r.key))} danger />
            </div>
          ))}
        </div>
        {rows.length > 0 && (
          <button type="button" className="secondary" onClick={addRow} style={{ marginTop: 8, fontSize: 13, padding: '5px 10px' }}>
            {t('+ Add a plan')}
          </button>
        )}
        <div className="form-grid" style={{ marginTop: 12 }}>
          <label>
            {t('Week starts on')}
            <select value={weekStartsOn} onChange={(e) => setWeekStartsOn(e.target.value)}>
              {WEEKDAYS.map((d, i) => (
                <option key={d} value={i}>
                  {t(d)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('Flag after (weeks in a row)')}
            <input type="number" min="1" step="1" value={flagWeeks} onChange={(e) => setFlagWeeks(e.target.value)} />
          </label>
          <p className="muted span-2" style={{ margin: 0, fontSize: 13 }}>
        {t('A student is flagged when they miss their plan, or exceed it, this many weeks in a row.')}
      </p>
        </div>
        <h3 style={{ marginBottom: 4 }}>{t('Skipped weeks')}</h3>
        <p className="muted" style={{ margin: '0 0 8px', fontSize: 13 }}>
        {t('For weeks the team doesn\'t meet. Meetings in a skipped week don\'t count toward attendance. Pick any day in the week.')}
      </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {skipped.length === 0 && <span className="muted">{t('None')}</span>}
          {[...skipped]
            .sort((a, b) => (a.date < b.date ? -1 : 1))
            .map((w) => {
              const start = weekStartISO(w.date, Number(weekStartsOn) || 0)
              return (
                <div key={w.date} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span>
                    {t('Week of')} {formatDate(start)}
                    {w.label && <span className="muted"> · {w.label}</span>}
                  </span>
                  <IconButton icon={TrashIcon} label={t('Stop skipping the week of {start}', { start })} onClick={() => setSkipped(skipped.filter((x) => x.date !== w.date))} danger />
                </div>
              )
            })}
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
          <input
            type="date"
            value={skipDate}
            onChange={(e) => setSkipDate(e.target.value)}
            aria-label={t('A day in the week to skip')}
            style={{ fontSize: 13, padding: '5px 8px' }}
          />
          <input
            value={skipLabel}
            onChange={(e) => setSkipLabel(e.target.value)}
            placeholder={t('Why (optional), e.g. Sukkot')}
            aria-label={t('Reason for skipping the week')}
            style={{ fontSize: 13, padding: '5px 8px', flex: 1, minWidth: 140 }}
          />
          <button
            type="button"
            className="secondary"
            style={{ fontSize: 13, padding: '5px 10px' }}
            disabled={!skipDate}
            onClick={() => {
              const startOfNew = weekStartISO(skipDate, Number(weekStartsOn) || 0)
              const already = skipped.some((w) => weekStartISO(w.date, Number(weekStartsOn) || 0) === startOfNew)
              if (!already) setSkipped([...skipped, { date: skipDate, label: skipLabel.trim() }])
              setSkipDate('')
              setSkipLabel('')
            }}
          >
            {t('Skip this week')}
          </button>
        </div>
        <div className="form-actions" style={{ marginTop: 10 }}>
          {saved && <span className="muted">{t('Saved.')}</span>}
          {error && <span className="form-error">{error}</span>}
          <button type="submit" disabled={saving}>
            {saving ? t('Saving…') : t('Save')}
          </button>
        </div>
      </form>
    </div>
  )
}
