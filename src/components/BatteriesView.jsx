import { useMemo, useState } from 'react'
import FormPanel from './FormPanel'
import DataTable from './DataTable'
import IconButton, { DownloadIcon, PencilIcon, TrashIcon } from './IconButton'
import { formatDate, todayISO } from '../lib/calc'
import {
  DEFAULT_BATTERY,
  DEFAULT_READING,
  RESISTANCE_COMPETITION_MAX_MILLIOHM,
  RESISTANCE_PRACTICE_MAX_MILLIOHM,
  batteryName,
  buildReading,
  formatNumber,
  groupBySeason,
  healthOf,
  healthScore,
  labelTaken,
  milliohmToOhms,
  newestReadingFirst,
  ohmsToMilliohm,
  readingProblem,
  seasonOf,
  summarizeBatteries,
} from '../lib/batteries'
import { downloadCSV } from '../lib/csv'
import { t } from '../lib/i18n'

// The colour says it all: green is ready for competition, yellow for practice,
// red for isolated testing only. The words are only for screen readers.
const TIER_LABEL = { competition: 'Competition ready', practice: 'Practice ready', testing: 'Testing only', unknown: 'No data', retired: 'Retired' }
const TREND_MARK = { '-1': '↓', 0: '', 1: '↑' }
const RING = 2 * Math.PI * 42

// How healthy the battery is, with its internal resistance (mΩ) in the middle.
// Empty until a resistance is logged.
function Ring({ summary }) {
  const score = healthScore(summary.latestResistance?.resistance)
  return (
    <div className={`bat-ring bat-${summary.health}`} role="img" aria-label={t(TIER_LABEL[summary.health])}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="bat-ring-track" cx="50" cy="50" r="42" />
        {score !== null && (
          <circle className="bat-ring-fill" cx="50" cy="50" r="42" strokeDasharray={`${Math.max(score, 0.03) * RING} ${RING}`} transform="rotate(-90 50 50)" />
        )}
      </svg>
      <div className="bat-ring-text" dir="ltr">
        <strong>{summary.latestResistance ? formatNumber(summary.latestResistance.resistance, 0) : '–'}</strong>
        <span>{TREND_MARK[summary.trend]}</span>
      </div>
    </div>
  )
}

// The resistance of the last readings as a line, with the 15 and 20 mΩ limits
// faint behind it. A line climbing toward them means the battery is wearing out.
function Graph({ values, width = 100, height = 28 }) {
  if (values.length < 2) return <div className="bat-graph bat-graph-empty" style={{ height }} aria-hidden="true" />
  // A fixed window (6 to 28 mΩ, wider only if a reading goes past it) so a
  // small rise is visible instead of being squashed against a zero baseline.
  const low = 6
  const top = Math.max(28, ...values)
  const y = (v) => height - 3 - ((Math.max(v, low) - low) / (top - low)) * (height - 6)
  const x = (i) => 2 + (i / (values.length - 1)) * (width - 4)
  return (
    <svg className="bat-graph" style={{ height }} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true" dir="ltr">
      <line className="bat-limit-practice" x1="0" x2={width} y1={y(RESISTANCE_COMPETITION_MAX_MILLIOHM)} y2={y(RESISTANCE_COMPETITION_MAX_MILLIOHM)} />
      <line className="bat-limit-testing" x1="0" x2={width} y1={y(RESISTANCE_PRACTICE_MAX_MILLIOHM)} y2={y(RESISTANCE_PRACTICE_MAX_MILLIOHM)} />
      <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
    </svg>
  )
}

// One battery: its number, the ring, its last V0 and V2, the graph, and a plus to log a reading.
function Card({ summary, withSeason, onOpen, onLog }) {
  const { battery, latest } = summary
  return (
    <div className={`bat-card bat-${summary.health}`}>
      <button type="button" className="bat-card-name" onClick={onOpen} aria-label={`${batteryName(battery, withSeason)} - ${t(TIER_LABEL[summary.health])}`}>
        {battery.label}
      </button>
      <Ring summary={summary} />
      <div className="bat-volts" dir="ltr">
        <span>{latest?.v0 != null ? formatNumber(latest.v0, 2) : '–'}</span>
        <span>{latest?.v2 != null ? formatNumber(latest.v2, 2) : '–'}</span>
      </div>
      <Graph values={summary.recent} />
      {!battery.retired && (
        <button type="button" className="bat-log" onClick={onLog} aria-label={t('Log reading')}>
          +
        </button>
      )}
    </div>
  )
}

// The team's batteries, one card each. Tap the + on a card to log a reading from
// the CTRE Battery Beak (V0, V2, internal resistance), or the dashed card to add
// a battery. `canManage` (admins) also allows editing, retiring and deleting
// batteries, editing and deleting readings, and the export; students can only
// add. The data and the writes come from the page around this (Batteries.jsx
// for admins, MyBatteries.jsx for students).
export default function BatteriesView({ batteries, readings, loading, canManage, onAddBattery, onUpdateBattery, onDeleteBattery, onAddReading, onUpdateReading, onDeleteReading }) {
  const [openId, setOpenId] = useState('')
  const [batteryForm, setBatteryForm] = useState(null)
  const [editingBattery, setEditingBattery] = useState(null)
  const [readingForm, setReadingForm] = useState(null)
  const [editingReading, setEditingReading] = useState(null)
  const [problem, setProblem] = useState('')

  const today = todayISO()
  const summaries = useMemo(() => summarizeBatteries(batteries, readings), [batteries, readings])
  const active = summaries.filter((s) => !s.battery.retired)
  const retired = summaries.filter((s) => s.battery.retired)
  const opened = summaries.find((s) => s.battery.id === openId) || null
  // Batteries of several seasons can be mixed in the export, so name them with the season.
  const multiSeason = new Set(batteries.map(seasonOf)).size > 1
  const labelOf = (id) => {
    const battery = batteries.find((b) => b.id === id)
    return battery ? batteryName(battery, multiSeason) : t('(deleted battery)')
  }
  const seasonGroups = groupBySeason(active)
  const sortedReadings = useMemo(() => readings.slice().sort(newestReadingFirst), [readings])

  function startBattery(battery = null) {
    setEditingBattery(battery)
    const { id: _id, createdAt: _c, ...fields } = battery || {}
    // A new battery starts in the newest season on the page (or this year, on an empty page).
    const season = battery ? '' : seasonGroups[0]?.season || String(new Date().getFullYear())
    setBatteryForm({ ...DEFAULT_BATTERY, season, ...fields })
  }

  function saveBattery(e) {
    e.preventDefault()
    const payload = { ...batteryForm, label: batteryForm.label.trim(), notes: batteryForm.notes.trim() }
    payload.season = String(payload.season ?? '').trim()
    if (labelTaken(batteries, payload.label, payload.season, editingBattery?.id)) {
      alert(t('There is already a battery with this label in this season.'))
      return
    }
    if (editingBattery) onUpdateBattery(editingBattery.id, payload)
    else onAddBattery(payload)
    setBatteryForm(null)
  }

  function toggleRetired(summary) {
    const { id: _id, createdAt: _c, ...fields } = summary.battery
    const retiring = !summary.battery.retired
    onUpdateBattery(summary.battery.id, { ...fields, retired: retiring }, `${retiring ? 'Retired' : 'Brought back'} battery "${fields.label}"`)
    setOpenId('')
  }

  function removeBattery(summary) {
    if (!confirm(t('Delete the battery "{label}" and its {n} readings?', { label: summary.battery.label, n: summary.uses }))) return
    onDeleteBattery(summary.battery)
    setOpenId('')
  }

  function startReading(batteryId, reading = null) {
    setOpenId('')
    setEditingReading(reading)
    setProblem('')
    if (reading) {
      const { id: _id, at: _a, by: _b, ...fields } = reading
      const text = (v) => (v === null || v === undefined ? '' : String(v))
      const typed = Object.fromEntries(['v0', 'v1', 'v2', 'charge'].map((k) => [k, text(fields[k])]))
      typed.resistance = milliohmToOhms(fields.resistance)
      setReadingForm({ ...DEFAULT_READING, ...fields, ...typed })
    } else {
      setReadingForm({ ...DEFAULT_READING, batteryId, date: today })
    }
  }

  function saveReading(e) {
    e.preventDefault()
    const message = readingProblem(readingForm)
    if (message) {
      setProblem(message)
      return
    }
    const payload = buildReading(readingForm, today)
    if (editingReading) onUpdateReading(editingReading.id, payload, labelOf(payload.batteryId))
    else onAddReading(payload, labelOf(payload.batteryId))
    setReadingForm(null)
  }

  function removeReading(reading) {
    if (!confirm(t('Delete this reading?'))) return
    onDeleteReading(reading.id, labelOf(reading.batteryId))
  }

  function handleExport() {
    const headers = ['Battery', 'Date', 'V0 (V)', 'V1 (V)', 'V2 (V)', 'Internal resistance (mΩ)', 'Charge (%)', 'Logged by']
    const rows = sortedReadings.map((r) => [labelOf(r.batteryId), r.date, r.v0 ?? '', r.v1 ?? '', r.v2 ?? '', r.resistance ?? '', r.charge ?? '', r.by || ''])
    downloadCSV('battery-readings.csv', headers, rows)
  }

  if (loading) return <div className="page-loading">{t('Loading batteries…')}</div>

  const previewHealth = readingForm ? healthOf(ohmsToMilliohm(readingForm.resistance)) : 'unknown'
  const allReadingColumns = [
    { key: 'date', header: t('Date'), sticky: 'left', nowrap: true, cell: (r) => formatDate(r.date) },
    { key: 'v0', header: 'V0', align: 'center', nowrap: true, cell: (r) => (r.v0 != null ? formatNumber(r.v0, 2) : '—') },
    { key: 'v2', header: 'V2', align: 'center', nowrap: true, cell: (r) => (r.v2 != null ? formatNumber(r.v2, 2) : '—') },
    {
      key: 'r',
      header: 'mΩ',
      align: 'center',
      nowrap: true,
      cell: (r) => (
        <span className="bat-dot-cell">
          <span className={`bat-dot bat-${healthOf(r.resistance)}`} aria-hidden="true" />
          {r.resistance != null ? formatNumber(r.resistance, 0) : '—'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      sticky: 'right',
      nowrap: true,
      cell: (r) => (
        <div className="row-actions">
          <IconButton icon={PencilIcon} label={t('Edit')} onClick={() => startReading(r.batteryId, r)} />
          <IconButton icon={TrashIcon} label={t('Delete')} onClick={() => removeReading(r)} danger />
        </div>
      ),
    },
  ]
  // Students can add readings but not change or delete them.
  const readingColumns = canManage ? allReadingColumns : allReadingColumns.filter((c) => c.key !== 'actions')

  const addCard = (
    <button key="add" type="button" className="bat-card bat-add" onClick={() => startBattery()} aria-label={t('Add battery')}>
      +
    </button>
  )

  return (
    <div className="page">
      <div className="page-header">
        <h1>{t('Batteries')}</h1>
        <div className="page-header-actions">
          {canManage && <IconButton icon={DownloadIcon} label={t('Export CSV')} onClick={handleExport} />}
        </div>
      </div>

      {active.length === 0 && <div className="bat-rack">{addCard}</div>}

      {seasonGroups.map((g, i) => {
        const rack = (
          <div className="bat-rack">
            {g.items.map((s) => (
              <Card key={s.battery.id} summary={s} withSeason={multiSeason} onOpen={() => setOpenId(s.battery.id)} onLog={() => startReading(s.battery.id)} />
            ))}
            {i === 0 && addCard}
          </div>
        )
        const name = g.season || t('No season')
        // The newest season is open; older seasons fold away until they are needed.
        return i === 0 ? (
          <section key={g.season} className="bat-season">
            <h2 className="bat-season-name">{name}</h2>
            {rack}
          </section>
        ) : (
          <details key={g.season} className="bat-season">
            <summary className="bat-season-name">{name}</summary>
            {rack}
          </details>
        )
      })}

      {retired.length > 0 && (
        <details className="bat-season">
          <summary className="bat-season-name">{t('Retired')}</summary>
          <div className="bat-rack">
            {retired.map((s) => (
              <Card key={s.battery.id} summary={s} withSeason onOpen={() => setOpenId(s.battery.id)} onLog={() => {}} />
            ))}
          </div>
        </details>
      )}

      <FormPanel open={!!opened} onClose={() => setOpenId('')} onSubmit={(e) => e.preventDefault()}>
        {opened && (
          <>
            <h2 className="bat-title">
              <span className={`bat-dot bat-${opened.health}`} aria-label={t(TIER_LABEL[opened.health])} />
              {batteryName(opened.battery, true)}
            </h2>
            <Graph values={opened.recent} width={320} height={72} />
            <DataTable cards columns={readingColumns} rows={opened.readings} emptyMessage={t('No readings yet.')} />
            <div className="form-actions">
              {canManage && (
                <>
                  <IconButton icon={PencilIcon} label={t('Edit')} onClick={() => { setOpenId(''); startBattery(opened.battery) }} />
                  <IconButton icon={TrashIcon} label={t('Delete')} onClick={() => removeBattery(opened)} danger />
                  <button type="button" className="secondary" onClick={() => toggleRetired(opened)}>
                    {opened.battery.retired ? t('Bring back') : t('Retire')}
                  </button>
                </>
              )}
              <button type="button" onClick={() => setOpenId('')}>
                {t('Close')}
              </button>
            </div>
          </>
        )}
      </FormPanel>

      <FormPanel open={!!batteryForm} onClose={() => setBatteryForm(null)} onSubmit={saveBattery}>
        {batteryForm && (
          <>
            <h2>{editingBattery ? t('Edit battery') : t('Add battery')}</h2>
            <div className="form-grid">
              <label>
                {t('Label')}
                <input value={batteryForm.label} onChange={(e) => setBatteryForm({ ...batteryForm, label: e.target.value })} placeholder={t('e.g. B7')} required autoFocus />
              </label>
              <label>
                {t('Season')}
                <input list="battery-seasons" inputMode="numeric" value={batteryForm.season} onChange={(e) => setBatteryForm({ ...batteryForm, season: e.target.value })} placeholder={String(new Date().getFullYear())} />
                <datalist id="battery-seasons">
                  {[...new Set(batteries.map(seasonOf).filter(Boolean))].map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </label>
            </div>
            <div className="form-actions">
              <button type="button" className="secondary" onClick={() => setBatteryForm(null)}>
                {t('Cancel')}
              </button>
              <button type="submit">{t('Save')}</button>
            </div>
          </>
        )}
      </FormPanel>

      <FormPanel open={!!readingForm} onClose={() => setReadingForm(null)} onSubmit={saveReading}>
        {readingForm && (
          <>
            <h2 className="bat-title">
              <span className={`bat-dot bat-${previewHealth}`} aria-hidden="true" />
              {labelOf(readingForm.batteryId)}
            </h2>
            <div className="bat-inputs">
              <label>
                <span>V0</span>
                <input type="number" inputMode="decimal" step="0.01" min="0" max="20" value={readingForm.v0} onChange={(e) => setReadingForm({ ...readingForm, v0: e.target.value })} placeholder="12.8" autoFocus />
              </label>
              <label>
                <span>V2</span>
                <input type="number" inputMode="decimal" step="0.01" min="0" max="20" value={readingForm.v2} onChange={(e) => setReadingForm({ ...readingForm, v2: e.target.value })} placeholder="11.9" />
              </label>
              <label>
                <span>Ω</span>
                <input type="number" inputMode="decimal" step="0.001" min="0" value={readingForm.resistance} onChange={(e) => setReadingForm({ ...readingForm, resistance: e.target.value })} placeholder="0.012" />
              </label>
            </div>
            <div className="bat-extra">
              <label>
                V1 <span className="muted">{t('(optional)')}</span>
                <input type="number" inputMode="decimal" step="0.01" min="0" max="20" value={readingForm.v1} onChange={(e) => setReadingForm({ ...readingForm, v1: e.target.value })} />
              </label>
              <label>
                {t('Charge (%)')} <span className="muted">{t('(optional)')}</span>
                <input type="number" inputMode="decimal" step="1" min="0" max="130" value={readingForm.charge} onChange={(e) => setReadingForm({ ...readingForm, charge: e.target.value })} />
              </label>
              <label>
                {t('Date')}
                <input type="date" value={readingForm.date} onChange={(e) => setReadingForm({ ...readingForm, date: e.target.value })} required />
              </label>
            </div>
            {problem && <p style={{ color: 'var(--danger)' }}>{t(problem)}</p>}
            <div className="form-actions">
              <button type="button" className="secondary" onClick={() => setReadingForm(null)}>
                {t('Cancel')}
              </button>
              <button type="submit">{t('Save')}</button>
            </div>
          </>
        )}
      </FormPanel>
    </div>
  )
}
