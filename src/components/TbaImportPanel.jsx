import { useEffect, useState } from 'react'
import FormPanel from './FormPanel'
import { useAuth } from '../context/AuthContext'
import { importTbaMatches, setTbaKey } from '../lib/actions'
import { formatDate, todayISO } from '../lib/calc'
import { explainTbaError, loadTbaSchedule, loadTbaYear, pickEvent, planTbaImport, tbaGet } from '../lib/tba'
import { t } from '../lib/i18n'

// The choice in the event list that means every event of the year.
const ALL_EVENTS = '*'

const STATUS = { new: { text: 'New', className: 'badge badge-ok' }, update: { text: 'Changed', className: 'badge badge-warn' }, same: { text: 'No change', className: 'badge badge-muted' } }

// The manual way in: set the team's Blue Alliance key (once), or pick another
// event than the one "Update from The Blue Alliance" chooses by itself, look at
// what would be added or changed, and import it (lib/tba.js). Matches that are
// already here only get the time, teams and score refreshed - never the
// checklists, battery, approval, points or notes.
export default function TbaImportPanel({ open, onClose, matches, savedKey }) {
  const { team } = useAuth()
  const ourTeam = String(team?.id || '')
  const today = todayISO()
  const [key, setKey] = useState(savedKey)
  const [changingKey, setChangingKey] = useState(false)
  const [year, setYear] = useState(today.slice(0, 4))
  const [events, setEvents] = useState([])
  const [choice, setChoice] = useState('')
  const [typedKey, setTypedKey] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [loaded, setLoaded] = useState(null) // { eventName, plan }
  const [selected, setSelected] = useState(() => new Set())

  const trimmedKey = key.trim()
  const showKey = !savedKey || changingKey
  // An event typed by hand wins over the list, so one the list is missing can still be taken.
  const eventKey = typedKey.trim().toLowerCase() || choice

  async function run(kind, work) {
    setBusy(kind)
    setError('')
    setDone('')
    try {
      await work()
      // A key that worked is saved for the whole team, so nobody has to type it again.
      if (trimmedKey && trimmedKey !== savedKey) await setTbaKey(team.id, trimmedKey)
      setChangingKey(false)
    } catch (err) {
      setError(explainTbaError(err))
    } finally {
      setBusy('')
    }
  }

  const findEvents = (useKey = trimmedKey) =>
    run('events', async () => {
      const list = await tbaGet(`/team/frc${ourTeam}/events/${year}/simple`, useKey)
      setEvents([...list].sort((a, b) => (a.start_date || '').localeCompare(b.start_date || '')))
      // A past season is taken whole; this year, the event happening now.
      setChoice(year !== today.slice(0, 4) && list.length > 1 ? ALL_EVENTS : pickEvent(list, today)?.key || '')
    })

  // With a saved key the events are looked up as soon as the panel opens.
  useEffect(() => {
    if (savedKey) findEvents(savedKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loadMatches = () =>
    run('matches', async () => {
      const all = eventKey === ALL_EVENTS
      let eventName
      let imported
      if (all) {
        imported = await loadTbaYear({ key: trimmedKey, ourTeam, events })
        eventName = t('All events {year}', { year })
      } else {
        const schedule = await loadTbaSchedule({ key: trimmedKey, ourTeam, today, eventKey })
        eventName = schedule.event.name
        imported = schedule.imported
      }
      const plan = planTbaImport(matches, imported)
      setLoaded({ eventName, plan, multi: all })
      setSelected(new Set(plan.filter((row) => row.status !== 'same').map((row) => row.match.tbaKey)))
    })

  const toggle = (id) =>
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const chosen = loaded ? loaded.plan.filter((row) => selected.has(row.match.tbaKey) && row.status !== 'same') : []

  async function handleImport() {
    setBusy('importing')
    setError('')
    try {
      const result = await importTbaMatches(team.id, chosen, loaded.eventName)
      setDone(t('Imported {added} new and updated {updated}.', result))
      setLoaded(null)
    } catch {
      setError(t('Could not save the matches - try again.'))
    } finally {
      setBusy('')
    }
  }

  return (
    <FormPanel open={open} onClose={onClose} onSubmit={(e) => e.preventDefault()}>
      <h2>{t('The Blue Alliance')}</h2>
      <p className="muted">
        {t('The teams on each alliance, the time and the alliance scores come from The Blue Alliance (thebluealliance.com). How we did, the points our robot scored, the battery and the checklists are yours to fill in - an update never changes them.')}
      </p>

      {showKey ? (
        <div className="form-grid">
          <label className="span-2">
            {t('The Blue Alliance read key')}
            <input type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" />
            <span className="muted" style={{ fontSize: 12 }}>
              {t('A free key from your account page on thebluealliance.com (Read API Keys). It is saved once for your team\'s admins; students cannot see it.')}
            </span>
          </label>
        </div>
      ) : (
        <p className="muted">
          {t('Using your team\'s saved key.')}{' '}
          <button type="button" className="link-btn" onClick={() => setChangingKey(true)}>
            {t('Change key')}
          </button>
        </p>
      )}

      <div className="form-grid">
        <label>
          {t('Year')}
          <input inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))} />
        </label>
        <div style={{ display: 'flex', alignItems: 'end' }}>
          <button type="button" className="secondary" onClick={() => findEvents()} disabled={!trimmedKey || year.length !== 4 || busy !== ''}>
            {busy === 'events' ? t('Loading…') : t('Find our events')}
          </button>
        </div>
        {events.length > 0 && (
          <div className="span-2" role="radiogroup" aria-label={t('Events found for your team')}>
            <span>{t('Events found for your team')}</span>
            <div className="filter-row">
              {events.length > 1 && (
                <button type="button" role="radio" aria-checked={choice === ALL_EVENTS} className={choice === ALL_EVENTS ? 'chip active' : 'chip'} onClick={() => setChoice(ALL_EVENTS)}>
                  {t('All {n} events', { n: events.length })}
                </button>
              )}
              {events.map((ev) => (
                <button key={ev.key} type="button" role="radio" aria-checked={choice === ev.key} className={choice === ev.key ? 'chip active' : 'chip'} onClick={() => setChoice(ev.key)}>
                  {ev.name} ({ev.key}){ev.start_date ? ` - ${formatDate(ev.start_date)}` : ''}
                </button>
              ))}
            </div>
          </div>
        )}
        <label className="span-2">
          {t('Another event')} <span className="muted">{t('(for example 2026isde1)')}</span>
          <input value={typedKey} onChange={(e) => setTypedKey(e.target.value)} />
        </label>
      </div>

      <div className="form-actions" style={{ justifyContent: 'flex-start' }}>
        <button type="button" onClick={loadMatches} disabled={!trimmedKey || !eventKey || busy !== ''}>
          {busy === 'matches' ? t('Loading…') : t('Load matches')}
        </button>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {done && <p className="match-note match-note-ok">{done}</p>}

      {loaded && (
        <>
          <h3 className="match-heading">{loaded.eventName}</h3>
          {loaded.plan.length === 0 ? (
            <p className="muted">{t('No matches for your team at this event yet.')}</p>
          ) : (
            loaded.plan.every((row) => row.status === 'same') && (
              <p className="match-note">{t('All of these matches are already in the app, unchanged - there is nothing new to pick.')}</p>
            )
          )}
          {loaded.plan.length > 0 && (
            <ul className="tba-list">
              {loaded.plan.map((row) => {
                const m = row.match
                const status = STATUS[row.status]
                return (
                  <li key={m.tbaKey}>
                    <label className="check-item">
                      <input type="checkbox" disabled={row.status === 'same'} checked={selected.has(m.tbaKey) && row.status !== 'same'} onChange={() => toggle(m.tbaKey)} />
                      <span>
                        <strong>{m.label}</strong> <span className="muted">{[loaded.multi && m.event, m.date && formatDate(m.date), m.time].filter(Boolean).join(' · ')}</span>
                        <br />
                        <span className="muted">
                          {t('Red alliance')}: {m.red.filter(Boolean).join(' ')} · {t('Blue alliance')}: {m.blue.filter(Boolean).join(' ')}
                          {m.result ? ` · ${m.result.red}–${m.result.blue}` : ''}
                        </span>
                      </span>
                    </label>
                    <span className={status.className}>{t(status.text)}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}

      <div className="form-actions">
        <button type="button" className="secondary" onClick={onClose}>
          {t('Close')}
        </button>
        {loaded && (
          <button type="button" onClick={handleImport} disabled={chosen.length === 0 || busy !== ''}>
            {busy === 'importing' ? t('Importing…') : t('Import selected ({n})', { n: chosen.length })}
          </button>
        )}
      </div>
    </FormPanel>
  )
}
