import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import DataTable from '../components/DataTable'
import { LOG_PAGE_SIZE, useLog } from '../lib/firestore-hooks'
import { purgeOldLogEntries } from '../lib/actions'
import { DEFAULT_LOG_RETENTION_DAYS, formatLocalDateTime } from '../lib/calc'
import { t } from '../lib/i18n'

// Every change made in this team's dashboard, who made it, and when (see
// logChange in actions.js, called alongside virtually every write in that
// file). There's no Cloud Function on this free plan to prune old entries
// on a schedule, so it happens here instead, once, the one place an admin
// is actually looking at the log.
export default function SystemLog() {
  const { team } = useAuth()
  // Only the newest entries are read; each Show more reads another page.
  const [max, setMax] = useState(LOG_PAGE_SIZE)
  const { data: entries, loading } = useLog(team?.id, max)
  // While the next page loads, keep showing what was already there.
  const [shown, setShown] = useState(entries)
  if (!loading && shown !== entries) setShown(entries)
  const rows = loading ? shown : entries
  const hasMore = rows.length >= max || (loading && rows.length > 0)
  const purgedFor = useRef(null)

  useEffect(() => {
    if (!team?.id || purgedFor.current === team.id) return
    purgedFor.current = team.id
    purgeOldLogEntries(team.id, team.logRetentionDays || DEFAULT_LOG_RETENTION_DAYS)
  }, [team?.id, team?.logRetentionDays])

  if (loading && rows.length === 0) return <div className="page-loading">{t('Loading system log…')}</div>

  return (
    <div className="page">
      <Link to="/settings" className="back-link">
        {t('← Settings')}
      </Link>
      <div className="page-header">
        <h1>{t('System log')}</h1>
      </div>
      <p className="muted" style={{ marginTop: -12 }}>
        {t('Every change made in this dashboard, who made it, and when. Entries older than')}{' '}
        {team?.logRetentionDays || DEFAULT_LOG_RETENTION_DAYS} {t('days are cleared automatically.')}
      </p>
      <DataTable cards
        columns={[
          { key: 'when', header: t('When'), nowrap: true, cellClassName: 'muted', cell: (e) => formatLocalDateTime(e.at) },
          { key: 'who', header: t('Who'), nowrap: true, cell: (e) => e.email || e.uid || t('Unknown') },
          { key: 'change', header: t('Change'), spread: true, cell: (e) => e.summary },
        ]}
        rows={rows}
        emptyMessage={t('Nothing logged yet.')}
      />
      {hasMore && (
        <button type="button" className="secondary" style={{ marginTop: 12 }} disabled={loading} onClick={() => setMax((m) => m + LOG_PAGE_SIZE)}>
          {loading ? t('Loading…') : t('Show older entries')}
        </button>
      )}
    </div>
  )
}
