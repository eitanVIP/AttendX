import { useEffect, useRef, useState } from 'react'
import FormPanel from './FormPanel'
import TeamNumberInput from './TeamNumberInput'
import { useAuth } from '../context/AuthContext'
import { addMatch, updateMatch } from '../lib/actions'
import { useBatteries } from '../lib/firestore-hooks'
import { batteryName } from '../lib/batteries'
import {
  SECTION_LABELS,
  approvalWarningCount,
  buildApproval,
  checklistReport,
  emptyMatch,
  matchOutcome,
  normalizeMatch,
  ourScores,
  pointsAboveAlliance,
  previousMatch,
  switchAlliance,
  warningLines,
} from '../lib/matches'
import { formatDate } from '../lib/calc'
import { t } from '../lib/i18n'

// The match form: the preview (who is on which alliance), the three checklists
// with a warning while they are not complete, the OK button that records an
// approval - with what was left unticked - the battery, and afterwards the
// result and how we did. `match` is a stored match, or null for a new one.
export default function MatchPanel({ open, onClose, match, defaults, events, templates, matches }) {
  const { team, user } = useAuth()
  const ourTeam = String(team?.id || '')
  const [form, setForm] = useState(() => (match ? normalizeMatch(match) : defaults || emptyMatch(ourTeam, '')))
  const [id, setId] = useState(match?.id || null)
  const [status, setStatus] = useState('')
  const closeTimer = useRef(null)
  // The panel closes a moment after an approval (long enough to read the confirmation); leaving earlier cancels that.
  useEffect(() => () => clearTimeout(closeTimer.current), [])

  const report = checklistReport(templates, form.checks)
  const outcome = matchOutcome(form)
  // A match that came from The Blue Alliance gets its final score from there; one added by hand has its score typed.
  const fromTba = !!match?.tbaKey
  // Our robot cannot have scored more than our whole alliance did.
  const pointsMax = pointsAboveAlliance(form)
  // The same battery two matches in a row is usually a mistake worth a second look.
  const before = previousMatch(matches, { ...form, id, createdAt: match?.createdAt })
  const sameBattery = !!form.battery.trim() && !!before && String(before.battery || '').trim().toLowerCase() === form.battery.trim().toLowerCase()
  const scores = ourScores(form)
  // The form's colour and the preview follow the alliance we are on: ours first, the opponents second.
  const ours = form.ourAlliance
  const theirs = ours === 'red' ? 'blue' : 'red'
  // Changes are applied to the latest form (a function gets it), so two quick
  // edits in a row never overwrite each other.
  const set = (changes) => setForm((current) => ({ ...current, ...(typeof changes === 'function' ? changes(current) : changes) }))

  // The battery is picked from the Batteries tab. A match saved before that
  // (a name typed by hand) keeps its name and shows it as an extra choice.
  const { data: teamBatteries } = useBatteries(team?.id)
  const batteryChoices = teamBatteries.filter((b) => !b.retired || b.id === form.batteryId)
  const pickedBattery = teamBatteries.find((b) => b.id === form.batteryId)
  const typedBattery = !pickedBattery && form.battery.trim() ? form.battery.trim() : ''
  const pickBattery = (value) => {
    const chosen = teamBatteries.find((b) => b.id === value)
    set(chosen ? { batteryId: chosen.id, battery: batteryName(chosen, true) } : value === '' ? { batteryId: '', battery: '' } : {})
  }
  const setTeam = (color, index, value) => set((c) => ({ [color]: c[color].map((n, i) => (i === index ? value : n)) }))
  const toggleCheck = (section, itemId) =>
    set((c) => {
      const ticked = c.checks[section]
      return { checks: { ...c.checks, [section]: ticked.includes(itemId) ? ticked.filter((x) => x !== itemId) : [...ticked, itemId] } }
    })

  const payloadOf = (state) => ({
    label: state.label.trim(),
    event: state.event.trim(),
    date: state.date,
    time: state.time,
    ourAlliance: state.ourAlliance,
    red: state.red.map((n) => n.trim()),
    blue: state.blue.map((n) => n.trim()),
    battery: state.battery.trim(),
    batteryId: state.batteryId || '',
    result: { red: state.result.red === '' ? '' : Number(state.result.red), blue: state.result.blue === '' ? '' : Number(state.result.blue) },
    performance: {
      rating: Number(state.performance.rating) || 0,
      notes: state.performance.notes.trim(),
      points: state.performance.points === '' ? '' : Number(state.performance.points),
    },
    checks: state.checks,
    approval: state.approval || null,
  })

  // Saves the form as it is now and remembers the match's id, so a second save
  // (or the OK button) updates it instead of making another.
  async function persist(state, summary) {
    const payload = payloadOf(state)
    if (id) await updateMatch(team.id, id, payload, summary)
    else setId(await addMatch(team.id, payload))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (pointsMax !== null) {
      setStatus('points')
      return
    }
    setStatus('saving')
    try {
      await persist(form)
      onClose()
    } catch {
      setStatus('failed')
    }
  }

  // OK on the checklists. With anything unticked it first shows the warning in
  // the panel and asks (the browser's own confirm box does not always show);
  // whatever is confirmed is saved with the list of what was not checked.
  function handleApprove() {
    // The OK button is not the form's Save, so the name and date are checked here.
    if (!form.label.trim() || !form.date) {
      setStatus('invalid')
      return
    }
    if (pointsMax !== null) {
      setStatus('points')
      return
    }
    if (report.sections.some((s) => s.missing.length > 0)) {
      setStatus('confirm')
      return
    }
    approve()
  }

  async function approve() {
    const missing = report.sections.filter((s) => s.missing.length > 0)
    const approval = buildApproval(templates, form.checks, user?.email)
    const next = { ...form, approval }
    setForm(next)
    setStatus('saving')
    try {
      await persist(next, `Approved the checklists for match "${form.label || form.date}"${missing.length ? ` with ${approvalWarningCount(approval)} not checked` : ''}`)
      setStatus('approved')
      closeTimer.current = setTimeout(onClose, 1200)
    } catch {
      setStatus('failed')
    }
  }

  const approval = form.approval
  const approvalWarnings = approvalWarningCount(approval)

  return (
    <FormPanel open={open} onClose={onClose} onSubmit={handleSubmit} data-alliance={form.ourAlliance}>
      <h2>{match || id ? t('Match') : t('New match')}</h2>
      {match?.tbaKey && <p className="muted">{t('The teams, the time and the scores of this match come from The Blue Alliance and update by themselves.')}</p>}

      <div className="form-grid">
        <label className="span-2">
          {t('Match')}
          <input value={form.label} placeholder={t('e.g. Qualification 12')} onChange={(e) => set({ label: e.target.value })} required />
        </label>
        <label>
          {t('Date')}
          <input type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} required />
        </label>
        <label>
          {t('Time')} <span className="muted">{t('(optional)')}</span>
          <input type="time" value={form.time} onChange={(e) => set({ time: e.target.value })} />
        </label>
        <label className="span-2">
          {t('Event')} <span className="muted">{t('(optional)')}</span>
          <input value={form.event} list="match-events" onChange={(e) => set({ event: e.target.value })} />
          <datalist id="match-events">
            {events.map((ev) => (
              <option key={ev.id} value={ev.name} />
            ))}
          </datalist>
        </label>
      </div>

      <div className="match-preview-head">
        <h3 className="match-heading">{t('Match preview')}</h3>
        <button type="button" className="chip" title={t('Switch sides')} aria-label={t('Switch sides')} onClick={() => setForm((c) => switchAlliance(c, theirs, ourTeam))}>
          ⇄
        </button>
      </div>
      <div className="match-alliances">
        {[ours, theirs].map((color) => (
          <div key={color} className={`match-alliance alliance-${color}${color === ours ? ' ours' : ''}`}>
            <strong>{color === ours ? t('Our alliance') : t('Opponents')}</strong>
            {form[color].map((number, i) => (
              <TeamNumberInput key={i} required={false} value={number} onChange={(value) => setTeam(color, i, value)} aria-label={t('{alliance} team {n}', { alliance: color === 'red' ? t('Red alliance') : t('Blue alliance'), n: i + 1 })} />
            ))}
          </div>
        ))}
      </div>

      <h3 className="match-heading">{t('Checklists')}</h3>
      {report.complete ? (
        <p className="match-note match-note-ok">{t('✓ Everything is checked.')}</p>
      ) : (
        <p className="match-note match-note-warn" role="alert">
          {t('⚠ Warning: {n} not checked.', { n: report.missingCount })}{' '}
          {report.sections
            .filter((s) => s.missing.length > 0)
            .map((s) => `${t(SECTION_LABELS[s.section])} ${s.missing.length}`)
            .join(', ')}
        </p>
      )}
      <div className="match-checks">
        {report.sections.map((s) => (
          <fieldset key={s.section} className="check-section">
            <legend>
              {t(SECTION_LABELS[s.section])}{' '}
              <span className={s.missing.length === 0 ? 'badge badge-ok' : 'badge badge-warn'}>
                {s.done}/{s.total}
              </span>
            </legend>
            {templates[s.section].map((item) => (
              <label key={item.id} className="check-item">
                <input type="checkbox" checked={form.checks[s.section].includes(item.id)} onChange={() => toggleCheck(s.section, item.id)} />
                <span>{t(item.text)}</span>
              </label>
            ))}
            {s.total === 0 && <span className="muted">{t('Nothing on this checklist.')}</span>}
          </fieldset>
        ))}
      </div>

      {status === 'confirm' && (
        <div className="match-note match-note-warn" role="alert">
          <strong>{t('Warning: not everything is checked.')}</strong>
          <ul>
            {warningLines(report.sections.filter((s) => s.missing.length > 0)).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <div className="match-confirm-actions">
            <button type="button" onClick={approve}>
              {t('Approve anyway')}
            </button>
            <button type="button" className="secondary" onClick={() => setStatus('')}>
              {t('Keep checking')}
            </button>
          </div>
        </div>
      )}
      <div className="match-approve">
        <button type="button" onClick={handleApprove} disabled={status === 'saving' || status === 'approved' || status === 'confirm'}>
          {status === 'saving' ? t('Saving…') : approval ? t('OK again - update the approval') : t('OK - ready for the match')}
        </button>
        {status === 'approved' && (
          <span className="match-note match-note-ok match-saved" role="status">
            {t('✓ Approved and saved.')}
          </span>
        )}
        {status !== 'approved' && approval && approvalWarnings === 0 && (
          <span className="match-note match-note-ok">{t('✓ Approved {when} by {who}.', { when: formatDate(approval.at.slice(0, 10)), who: approval.by || '-' })}</span>
        )}
      </div>
      {approval && approvalWarnings > 0 && (
        <div className="match-note match-note-warn" role="alert">
          <strong>{t('⚠ Approved with {n} not checked ({when}, {who}):', { n: approvalWarnings, when: formatDate(approval.at.slice(0, 10)), who: approval.by || '-' })}</strong>
          <ul>
            {warningLines(approval.warnings).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="form-grid" style={{ marginTop: 12 }}>
        <label className="span-2">
          {t('Battery used')}
          <select value={pickedBattery ? pickedBattery.id : typedBattery ? 'typed' : ''} onChange={(e) => pickBattery(e.target.value)}>
            <option value="">-</option>
            {typedBattery && <option value="typed">{typedBattery}</option>}
            {batteryChoices.map((b) => (
              <option key={b.id} value={b.id}>
                {batteryName(b, true)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {sameBattery && (
        <p className="match-note match-note-warn" role="status">
          {t('⚠ Same battery as the previous match ({label}). Make sure it was swapped or recharged.', { label: before.label || formatDate(before.date) })}
        </p>
      )}

      <h3 className="match-heading">{t('Result')}</h3>
      {fromTba ? (
        // The final score comes from The Blue Alliance and arrives by itself, so there is nothing to type.
        <p className="match-note">
          {scores
            ? t('Final score from The Blue Alliance: red {red}, blue {blue}.', { red: form.result.red, blue: form.result.blue })
            : t('Not played yet - the final score arrives from The Blue Alliance by itself.')}
        </p>
      ) : (
      <div className="form-grid">
        <label>
          {t('Red score')}
          <input type="number" min="0" inputMode="numeric" value={form.result.red} onChange={(e) => {
              const value = e.target.value
              set((c) => ({ result: { ...c.result, red: value } }))
            }} />
        </label>
        <label>
          {t('Blue score')}
          <input type="number" min="0" inputMode="numeric" value={form.result.blue} onChange={(e) => {
              const value = e.target.value
              set((c) => ({ result: { ...c.result, blue: value } }))
            }} />
        </label>
      </div>
      )}
      {scores && (
        <p className="match-note">
          {outcome === 'win' ? t('We won') : outcome === 'loss' ? t('We lost') : t('Tie')} {scores.us} – {scores.them}
        </p>
      )}

      <h3 className="match-heading">{t('How we did')}</h3>
      <div className="filter-row" style={{ margin: '0 0 8px' }}>
        <span className="muted">{t('Rating')}</span>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            className={form.performance.rating === n ? 'chip active' : 'chip'}
            aria-pressed={form.performance.rating === n}
            onClick={() => set((c) => ({ performance: { ...c.performance, rating: c.performance.rating === n ? 0 : n } }))}
          >
            {n}
          </button>
        ))}
      </div>
      <label>
        {t('Points our robot scored')}
        <input
          type="number"
          min="0"
          inputMode="numeric"
          value={form.performance.points}
          onChange={(e) => {
            const value = e.target.value
            set((c) => ({ performance: { ...c.performance, points: value } }))
          }}
          aria-invalid={pointsMax !== null}
        />
        {pointsMax !== null && (
          <span className="form-error" role="alert">
            {t('Our robot cannot have scored more than our whole alliance did ({max}). Please check the points.', { max: pointsMax })}
          </span>
        )}
      </label>
      <label>
        {t('Notes')}
        <textarea
          rows={3}
          value={form.performance.notes}
          placeholder={t('Autonomous, teleop, endgame, what broke, what to fix before the next match')}
          onChange={(e) => {
            const value = e.target.value
            set((c) => ({ performance: { ...c.performance, notes: value } }))
          }}
        />
      </label>

      <div className="form-actions">
        {status === 'points' && pointsMax !== null && <span className="form-error">{t('Fix the points our robot scored first.')}</span>}
        {status === 'invalid' && <span className="form-error">{t('Give the match a name and a date first.')}</span>}
        {status === 'failed' && <span className="form-error">{t('Could not save - try again.')}</span>}
        <button type="button" className="secondary" onClick={onClose}>
          {t('Cancel')}
        </button>
        <button type="submit" disabled={status === 'saving'}>
          {t('Save')}
        </button>
      </div>
    </FormPanel>
  )
}
