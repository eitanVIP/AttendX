import { useEffect } from 'react'
import DataTable from '../../components/DataTable'
import { useTrash } from '../../lib/firestore-hooks'
import { formatDate } from '../../lib/calc'
import { deleteForever, purgeOldTrash, restoreFromTrash } from '../../lib/actions'
import { t } from '../../lib/i18n'
import { TRASH_DAYS } from '../../lib/trash'
import IconButton, { TrashIcon, UndoIcon } from '../../components/IconButton'

const TRASH_KIND_LABELS = { student: 'Student', session: 'Meeting', task: 'Task', match: 'Match' }

// Students, meetings, tasks and matches that were deleted in the last month, with a way
// to put them back (see lib/trash.js).
export default function RecentlyDeletedSection({ teamId }) {
  const { data: items } = useTrash(teamId)

  useEffect(() => {
    if (teamId) purgeOldTrash(teamId)
  }, [teamId])

  async function handleRestore(entry) {
    await restoreFromTrash(teamId, entry)
  }

  async function handleForever(entry) {
    if (!confirm(t('Delete "{name}" for good? This cannot be undone.', { name: entry.label }))) return
    await deleteForever(teamId, entry)
  }

  const columns = [
    { key: 'what', header: t('Deleted'), spread: true, cell: (entry) => entry.label },
    { key: 'kind', header: t('Type'), nowrap: true, cellClassName: 'muted', cell: (entry) => t(TRASH_KIND_LABELS[entry.kind] || entry.kind) },
    { key: 'when', header: t('Date'), nowrap: true, cellClassName: 'muted', cell: (entry) => formatDate((entry.deletedAt || '').slice(0, 10)) },
    {
      key: 'actions',
      header: '',
      cell: (entry) => (
        <div className="row-actions">
          <IconButton icon={UndoIcon} label={t('Restore')} onClick={() => handleRestore(entry)} />
          <IconButton icon={TrashIcon} label={t('Delete for good')} onClick={() => handleForever(entry)} danger />
        </div>
      ),
    },
  ]

  return (
    <div className="settings-section">
      <h2>{t('Recently deleted')}</h2>
      <p className="muted">
        {t('Deleted students, meetings, tasks and matches are kept for {days} days. Restore puts one back exactly as it was.', { days: TRASH_DAYS })}
      </p>
      <DataTable cards columns={columns} rows={items} emptyMessage={t('Nothing was deleted recently.')} style={{ maxWidth: 560 }} />
    </div>
  )
}
