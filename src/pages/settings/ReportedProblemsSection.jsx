import { useEffect } from 'react'
import DataTable from '../../components/DataTable'
import { useErrors } from '../../lib/firestore-hooks'
import { formatDate } from '../../lib/calc'
import { clearErrors, purgeOldErrors } from '../../lib/actions'
import { t } from '../../lib/i18n'

// Crashes and unexpected errors people ran into on the site (lib/errorReport.js).
export default function ReportedProblemsSection({ teamId }) {
  const { data: errors } = useErrors(teamId)

  useEffect(() => {
    if (teamId) purgeOldErrors(teamId)
  }, [teamId])

  const columns = [
    { key: 'when', header: t('When'), nowrap: true, cellClassName: 'muted', cell: (e) => `${formatDate((e.at || '').slice(0, 10))} ${(e.at || '').slice(11, 16)}` },
    { key: 'who', header: t('Who'), nowrap: true, cellClassName: 'muted', cell: (e) => e.who },
    { key: 'page', header: t('Page'), nowrap: true, cellClassName: 'muted', cell: (e) => e.page },
    { key: 'message', header: t('Problem'), spread: true, cell: (e) => <span title={e.stack || ''}>{e.message}</span> },
  ]

  return (
    <div className="settings-section">
      <h2>{t('Reported problems')}</h2>
      <p className="muted">{t('When something breaks for someone using the site, a short note lands here (the error, the page, who it was). Notes are cleared after 30 days.')}</p>
      <DataTable cards columns={columns} rows={errors} emptyMessage={t('No problems reported.')} style={{ maxWidth: 760 }} />
      {errors.length > 0 && (
        <button type="button" className="secondary" onClick={() => clearErrors(teamId, errors)}>
          {t('Clear all')}
        </button>
      )}
    </div>
  )
}
