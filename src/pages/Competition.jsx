import { useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import DataTable from '../components/DataTable'
import MatchPanel from '../components/MatchPanel'
import MatchChecklistsEditor from '../components/MatchChecklistsEditor'
import UndoBar from '../components/UndoBar'
import TbaImportPanel from '../components/TbaImportPanel'
import IconButton, { DownloadIcon, PencilIcon, TrashIcon } from '../components/IconButton'
import useUndo from '../lib/useUndo'
import useSyncStatus from '../lib/useSyncStatus'
import { useEvents, useMatchChecklists, useMatches, useTbaKey } from '../lib/firestore-hooks'
import { deleteMatch, importTbaMatches, restoreFromTrash } from '../lib/actions'
import { explainTbaError, loadTbaSchedule, planTbaImport } from '../lib/tba'
import { batteryStats, checklistReport, checklistState, matchCsv, matchSeasons, matchesInSeason, matchOutcome, OTHER_SEASON, newMatchDefaults, ourScores, seasonSummary, splitMatches, usedBatteries, warningLines } from '../lib/matches'
import { downloadCSV } from '../lib/csv'
import { formatDate, todayISO } from '../lib/calc'
import { MATCH_SECTIONS, SECTION_LABELS } from '../lib/matches'
import { t } from '../lib/i18n'

const STATE_BADGES = {
  approved: { className: 'badge badge-ok', text: '✓ Approved' },
  'approved-warnings': { className: 'badge badge-warn', text: '⚠ Approved with warnings' },
  ready: { className: 'badge badge-ok', text: '✓ All checked' },
  incomplete: { className: 'badge badge-warn', text: '⚠ Not complete' },
  'not-started': { className: 'badge badge-muted', text: 'Not started' },
}

// The next match on top: who plays, and how far the checklists are.
function NextMatch({ match, templates, teamsCell, onOpen }) {
  const report = checklistReport(templates, match.checks)
  const state = checklistState(templates, match)
  const badge = STATE_BADGES[state]
  return (
    <div className="match-next card">
      <div className="match-next-head">
        <div>
          <span className="muted">{t('Next match')}</span>
          <h2 style={{ margin: '2px 0' }}>{match.label || formatDate(match.date)}</h2>
          <span className="muted">{[formatDate(match.date), match.time, match.event].filter(Boolean).join(' · ')}</span>
        </div>
        <button type="button" onClick={onOpen}>
          {t('Open')}
        </button>
      </div>
      <div className="match-next-alliances">
        {teamsCell(match, 'red')}
        <span className="muted">{t('vs')}</span>
        {teamsCell(match, 'blue')}
      </div>
      <div className="match-next-progress">
        {MATCH_SECTIONS.map((section) => {
          const s = report.sections.find((x) => x.section === section)
          return (
            <span key={section} className={s.missing.length === 0 ? 'badge badge-ok' : 'badge badge-warn'}>
              {t(SECTION_LABELS[section])} {s.done}/{s.total}
            </span>
          )
        })}
        <span className={badge.className}>{state === 'incomplete' ? t('⚠ {n} not checked', { n: report.missingCount }) : t(badge.text)}</span>
      </div>
    </div>
  )
}

// Its own tab for the competition: the matches (who played whom, the battery,
// the result and how we did) and the pre-match checklists for the robot, with a
// warning for anything left unticked - also when someone presses OK anyway.
// Admin only (it is not in the student pages, and firestore.rules gives
// students nothing under matches).
export default function Competition() {
  const { team } = useAuth()
  const { data: matches, loading, pending: matchesPending } = useMatches(team?.id)
  const net = useSyncStatus()
  const { templates, loading: templatesLoading } = useMatchChecklists(team?.id)
  const { data: events } = useEvents(team?.id)
  const [view, setView] = useState('matches') // 'matches' | 'checklists'
  const [pick, setPick] = useState({ year: null, event: '' }) // year null = the latest season, '' = all seasons; event '' = the whole season
  const [panel, setPanel] = useState({ open: false, match: null, defaults: null, key: 0 })
  const { key: tbaKey, loading: tbaKeyLoading } = useTbaKey(team?.id)
  const [tba, setTba] = useState({ open: false, key: 0 })
  const [sync, setSync] = useState({ busy: false, last: null, error: '' })
  const [autoSync, setAutoSync] = useState(() => {
    try {
      return localStorage.getItem('attendx.tbaAuto') === '1'
    } catch {
      return false
    }
  })
  const syncing = useRef(false)
  const matchesRef = useRef([])
  const syncRef = useRef(null)
  const undoBar = useUndo()
  const today = todayISO()
  const ourTeam = String(team?.id || '')

  // The list, the totals, the batteries and the export follow the season or event picked on top.
  const seasons = useMemo(() => matchSeasons(matches), [matches])
  const pickedYear = pick.year === null ? (seasons.length > 0 ? seasons[0].year : '') : pick.year
  const filterYear = seasons.some((s) => s.year === pickedYear) ? pickedYear : ''
  const pickedSeason = seasons.find((s) => s.year === filterYear)
  const filterEvent = seasons.some((s) => s.year === filterYear && s.events.some((e) => e.event === pick.event)) ? pick.event : ''
  const shown = useMemo(() => matchesInSeason(matches, filterYear, filterEvent), [matches, filterYear, filterEvent])
  const { upcoming, played } = useMemo(() => splitMatches(shown), [shown])
  const batteries = useMemo(() => usedBatteries(matches), [matches])
  const summary = useMemo(() => seasonSummary(shown), [shown])
  const batteryRows = useMemo(() => batteryStats(shown), [shown])

  // Takes the team's schedule from The Blue Alliance by itself: finds the event
  // that is on (or next), then adds new matches and refreshes the time, teams
  // and scores of the ones already here.
  async function syncNow({ auto = false } = {}) {
    if (syncing.current || !tbaKey) return
    // The Blue Alliance needs a connection: a timed update just waits for one.
    if (!net.online) {
      if (!auto) setSync((s) => ({ ...s, error: t('You are offline - the update from The Blue Alliance needs a connection.') }))
      return
    }
    syncing.current = true
    setSync((s) => ({ ...s, busy: true, error: '' }))
    try {
      const { event, imported } = await loadTbaSchedule({ key: tbaKey, ourTeam, today: todayISO() })
      const rows = planTbaImport(matchesRef.current, imported).filter((row) => row.status !== 'same')
      const result = rows.length > 0 ? await importTbaMatches(team.id, rows, event.name) : { added: 0, updated: 0 }
      setSync({ busy: false, error: '', last: { at: new Date(), event: event.name, empty: imported.length === 0, ...result } })
    } catch (err) {
      setSync((s) => ({ ...s, busy: false, error: explainTbaError(err) }))
    } finally {
      syncing.current = false
    }
  }

  // The effects below always call the latest syncNow / matches.
  useEffect(() => {
    matchesRef.current = matches
    syncRef.current = syncNow
  })

  // Back online with automatic updates on: catch up at once.
  useEffect(() => {
    if (net.online && autoSync && tbaKey) syncRef.current?.({ auto: true })
  }, [net.online, autoSync, tbaKey])

  // While the tab is open and automatic updates are on: now, and every 2 minutes.
  useEffect(() => {
    if (!autoSync || !tbaKey) return
    const id = setInterval(() => syncRef.current?.({ auto: true }), 120000)
    return () => clearInterval(id)
  }, [autoSync, tbaKey])

  function toggleAutoSync(on) {
    setAutoSync(on)
    try {
      localStorage.setItem('attendx.tbaAuto', on ? '1' : '0')
    } catch {
      // storage unavailable - it just won't be remembered
    }
  }

  const openTba = () => setTba((p) => ({ open: true, key: p.key + 1 }))
  const openPanel = (match = null) => setPanel((p) => ({ open: true, match, defaults: match ? null : newMatchDefaults(shown, ourTeam, today), key: p.key + 1 }))
  const closePanel = () => setPanel((p) => ({ ...p, open: false }))

  function handleExport() {
    const { headers, rows } = matchCsv(shown, templates)
    downloadCSV(`matches-${team.id}-${today}.csv`, headers, rows)
  }

  async function handleDelete(match) {
    if (!confirm(t('Delete the match "{name}"?', { name: match.label || formatDate(match.date) }))) return
    const entry = await deleteMatch(team.id, match)
    if (entry) undoBar.offer(t('Deleted "{name}"', { name: match.label || formatDate(match.date) }), () => restoreFromTrash(team.id, entry))
  }

  const teamsCell = (match, color) => (
    <span className={`match-teams alliance-${color}${match.ourAlliance === color ? ' ours' : ''}`}>
      {match[color].filter(Boolean).map((n, i) => (
        <span key={i} className={n === ourTeam ? 'match-team match-team-us' : 'match-team'}>
          {n}
        </span>
      ))}
    </span>
  )

  const columns = [
    {
      key: 'match',
      header: t('Match'),
      sticky: 'left',
      nowrap: true,
      cell: (m) => (
        <div>
          <button type="button" className="link-btn" onClick={() => openPanel(m)}>
            <strong>{m.label || '-'}</strong>
          </button>
          <div className="muted" style={{ fontSize: 12 }}>
            {[formatDate(m.date), m.time, m.event].filter(Boolean).join(' · ')}
          </div>
        </div>
      ),
    },
    { key: 'red', header: t('Red alliance'), nowrap: true, cell: (m) => teamsCell(m, 'red') },
    { key: 'blue', header: t('Blue alliance'), nowrap: true, cell: (m) => teamsCell(m, 'blue') },
    {
      key: 'result',
      header: t('Result'),
      nowrap: true,
      cell: (m) => {
        const scores = ourScores(m)
        if (!scores) return <span className="muted">-</span>
        const outcome = matchOutcome(m)
        return (
          <span>
            {scores.us} – {scores.them}{' '}
            <span className={outcome === 'win' ? 'badge badge-ok' : outcome === 'loss' ? 'badge badge-danger' : 'badge badge-muted'}>
              {outcome === 'win' ? t('Win') : outcome === 'loss' ? t('Loss') : t('Tie')}
            </span>
          </span>
        )
      },
    },
    { key: 'battery', header: t('Battery'), nowrap: true, cell: (m) => m.battery || <span className="muted">-</span> },
    {
      key: 'checklists',
      header: t('Checklists'),
      nowrap: true,
      cell: (m) => {
        const state = checklistState(templates, m)
        const badge = STATE_BADGES[state]
        const open = m.approval ? m.approval.warnings : checklistReport(templates, m.checks).sections.filter((s) => s.missing.length > 0)
        const title = open.length > 0 ? warningLines(open).join('\n') : undefined
        const text = state === 'incomplete' ? t('⚠ {n} not checked', { n: checklistReport(templates, m.checks).missingCount }) : t(badge.text)
        return (
          <span className={badge.className} title={title}>
            {text}
          </span>
        )
      },
    },
    {
      key: 'actions',
      header: '',
      sticky: 'right',
      nowrap: true,
      cell: (m) => (
        <div className="row-actions">
          <IconButton icon={PencilIcon} label={t('Edit')} onClick={() => openPanel(m)} />
          <IconButton icon={TrashIcon} label={t('Delete')} onClick={() => handleDelete(m)} danger />
        </div>
      ),
    },
  ]

  if (loading || templatesLoading || tbaKeyLoading) return <div className="page-loading">{t('Loading…')}</div>

  return (
    <div className="page">
      <UndoBar undo={undoBar.undo} onClose={undoBar.clear} />
      <div className="page-header">
        <h1>{t('Competition')}</h1>
        <div className="page-header-actions competition-header-actions">
          {view === 'matches' && (
            <>
              <span className="icon-group">
                <IconButton icon={DownloadIcon} label={t('Export CSV')} onClick={handleExport} disabled={shown.length === 0} />
              </span>
              <button type="button" className="secondary" onClick={() => (tbaKey ? syncNow() : openTba())} disabled={sync.busy}>
                {sync.busy ? t('Updating…') : t('Update from The Blue Alliance')}
              </button>
              <button onClick={() => openPanel(null)}>{t('+ Add match')}</button>
            </>
          )}
        </div>
      </div>

      {net.failed ? (
        <div className="offline-bar offline-bar-error" role="alert">
          <span>{t('Some changes could not be uploaded. Please check the matches and save them again.')}</span>
          <button type="button" className="secondary" onClick={net.clearFailed}>
            {t('OK')}
          </button>
        </div>
      ) : !net.online ? (
        <div className="offline-bar offline-bar-offline" role="status">
          {t('No connection - keep working. Everything you save stays on this device and uploads by itself when you are back online.')}
        </div>
      ) : net.pending || matchesPending ? (
        <div className="offline-bar" role="status">
          {t('Saved on this device - uploading as soon as there is a connection.')}
        </div>
      ) : (
        <div className="offline-bar offline-bar-quiet">
          {net.saved ? t('✓ Everything is saved. This also works with no signal.') : t('To use this with no signal, open the app once with a connection and leave it open for a moment.')}
        </div>
      )}

      <div className="filter-row">
        <button type="button" className={view === 'matches' ? 'chip active' : 'chip'} onClick={() => setView('matches')}>
          {t('Matches')} ({matches.length})
        </button>
        <button type="button" className={view === 'checklists' ? 'chip active' : 'chip'} onClick={() => setView('checklists')}>
          {t('Checklists')}
        </button>
      </div>

      {view === 'matches' && (seasons.length > 1 || (seasons[0]?.events.length || 0) > 1) && (
        <div className="match-seasons">
          {seasons.length > 1 && (
            <div className="filter-row match-events" role="group" aria-label={t('Season')}>
              <span className="muted">{t('Season')}</span>
              {seasons.map((s) => (
                <button key={s.year} type="button" className={filterYear === s.year ? 'chip active' : 'chip'} onClick={() => setPick({ year: s.year, event: '' })}>
                  {s.year === OTHER_SEASON ? t('Other') : s.year} ({s.count})
                </button>
              ))}
              <button type="button" className={filterYear === '' ? 'chip active' : 'chip'} onClick={() => setPick({ year: '', event: '' })}>
                {t('All seasons')} ({matches.length})
              </button>
            </div>
          )}
          {pickedSeason && pickedSeason.events.length > 1 && (
            <div className="filter-row match-events" role="group" aria-label={t('Event')}>
              <span className="muted">{t('Event')}</span>
              <button type="button" className={filterEvent === '' ? 'chip active' : 'chip'} onClick={() => setPick({ year: pickedSeason.year, event: '' })}>
                {t('All events')} ({pickedSeason.count})
              </button>
              {pickedSeason.events.map((e) => (
                <button key={e.event} type="button" className={filterEvent === e.event ? 'chip active' : 'chip'} onClick={() => setPick({ year: pickedSeason.year, event: e.event })}>
                  {e.event} ({e.count})
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {view === 'matches' && (
        <div className="match-sync">
          {tbaKey ? (
            <>
              <span className="muted">
                {sync.last?.empty
                  ? t('No matches for your team at {event} yet - The Blue Alliance publishes the schedule shortly before the event.', { event: sync.last.event })
                  : sync.last
                  ? t('Updated {time} - {event}: {added} new, {updated} changed.', { time: sync.last.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), event: sync.last.event, added: sync.last.added, updated: sync.last.updated })
                  : t('Not updated yet.')}
              </span>
              <label className="check-item">
                <input type="checkbox" checked={autoSync} onChange={(e) => toggleAutoSync(e.target.checked)} />
                <span>{t('Update automatically every 2 minutes')}</span>
              </label>
              <button type="button" className="link-btn" onClick={openTba}>
                {t('Other event or key…')}
              </button>
            </>
          ) : (
            <span className="muted">{t('Connect The Blue Alliance once and the teams, times and scores of your matches fill in by themselves.')}</span>
          )}
          {sync.error && (
            <span className="form-error" role="alert">
              {sync.error}
            </span>
          )}
        </div>
      )}

      {view === 'matches' ? (
        <>
          {upcoming.length > 0 && <NextMatch match={upcoming[0]} templates={templates} teamsCell={teamsCell} onOpen={() => openPanel(upcoming[0])} />}
          {summary.played > 0 && (
            <div className="match-stats">
              <div className="match-stat">
                <span className="muted">{t('Record')}</span>
                <strong>
                  {summary.wins}-{summary.losses}-{summary.ties}
                </strong>
              </div>
              <div className="match-stat">
                <span className="muted">{t('Average score')}</span>
                <strong>{Math.round(summary.avgScore)}</strong>
              </div>
              <div className="match-stat">
                <span className="muted">{t('Average rating')}</span>
                <strong>{summary.avgRating === null ? '-' : summary.avgRating.toFixed(1)}</strong>
              </div>
              {summary.avgPoints !== null && (
                <div className="match-stat">
                  <span className="muted">{t('Our points (average)')}</span>
                  <strong>{Math.round(summary.avgPoints)}</strong>
                </div>
              )}
              <div className="match-stat">
                <span className="muted">{t('Matches played')}</span>
                <strong>{summary.played}</strong>
              </div>
            </div>
          )}
          {batteryRows.length > 0 && (
            <div className="match-batteries">
              <span className="muted">{t('Batteries')}</span>
              {batteryRows.map((b) => (
                <span key={b.battery} className="badge badge-muted" title={t('Last used {date}', { date: formatDate(b.last) })}>
                  {b.battery} · {t('{n} matches', { n: b.matches })} · {b.wins}-{b.losses}-{b.ties}
                </span>
              ))}
            </div>
          )}
          <h2>{t('Upcoming')}</h2>
          <DataTable cards columns={columns} rows={upcoming} emptyMessage={t('No upcoming matches. Add the next one with "+ Add match", or press "Update from The Blue Alliance" to fill them in by themselves.')} />
          <h2 style={{ marginTop: 20 }}>{t('Played')}</h2>
          <DataTable cards columns={columns} rows={played} emptyMessage={t('No match has a result yet.')} />
        </>
      ) : (
        <MatchChecklistsEditor teamId={team.id} templates={templates} />
      )}

      <TbaImportPanel key={`tba-${tba.key}`} open={tba.open} onClose={() => setTba((p) => ({ ...p, open: false }))} matches={matches} savedKey={tbaKey} />
      <MatchPanel key={panel.key} open={panel.open} onClose={closePanel} match={panel.match} defaults={panel.defaults} events={events} templates={templates} batteries={batteries} matches={matches} />
    </div>
  )
}
