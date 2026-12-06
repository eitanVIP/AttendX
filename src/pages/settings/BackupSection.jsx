import { useState } from 'react'
import { todayISO } from '../../lib/calc'
import { collectBackup, downloadJSON } from '../../lib/backup'
import { t } from '../../lib/i18n'

// One file with everything the team has on the site, for safekeeping.
export default function BackupSection({ teamId }) {
  const [withLog, setWithLog] = useState(false)
  const [status, setStatus] = useState('idle') // 'idle' | 'running' | 'done' | 'failed'
  const [error, setError] = useState('')

  async function handleBackup() {
    setStatus('running')
    setError('')
    try {
      const backup = await collectBackup(teamId, { withLog })
      downloadJSON(`attendx-backup-${teamId}-${todayISO()}.json`, backup)
      setStatus('done')
    } catch (err) {
      setError(err.message || String(err))
      setStatus('failed')
    }
  }

  return (
    <div className="settings-section">
      <h2>{t('Backup')}</h2>
      <p className="muted">
        {t('Downloads everything your team has on the site (students, meetings, attendance, tasks, parts, settings) as one file. It includes your team codes, so keep it private.')}
      </p>
      <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <input type="checkbox" style={{ width: 'auto', margin: 0 }} checked={withLog} onChange={(e) => setWithLog(e.target.checked)} />
        {t('Include the change log (large)')}
      </label>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <button type="button" className="secondary" onClick={handleBackup} disabled={status === 'running'}>
          {status === 'running' ? t('Preparing…') : t('Download backup')}
        </button>
        {status === 'done' && <span className="muted">{t('Backup saved.')}</span>}
        {status === 'failed' && <span className="form-error">{t('The backup failed: {message}', { message: error })}</span>}
      </div>
    </div>
  )
}
