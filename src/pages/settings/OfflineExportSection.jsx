import { useState } from 'react'
import { exportOfflineSite } from '../../lib/offlineExport'
import { t } from '../../lib/i18n'

export default function OfflineExportSection() {
  const [status, setStatus] = useState('idle') // 'idle' | 'running' | 'done'
  const [progress, setProgress] = useState(null) // { current, total, label }
  const [failed, setFailed] = useState([])

  async function handleExport() {
    setStatus('running')
    setFailed([])
    const result = await exportOfflineSite((current, total, label) => setProgress({ current, total, label }))
    if (result.cancelled) {
      setStatus('idle')
      return
    }
    setFailed(result.failed)
    setStatus('done')
  }

  return (
    <div className="settings-section">
      <h2>
        {t('Offline export')} <span className="badge badge-warn">{t('Beta')}</span>
      </h2>
      <p className="muted">
        {t('Beta - a rough offline backup. Saves the main pages as HTML files you can open without internet; nothing on them stays live. Chrome/Edge asks for a folder, other browsers download them instead.')}
      </p>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <button type="button" className="secondary" onClick={handleExport} disabled={status === 'running'}>
          {status === 'running' ? t('Exporting…') : t('Export offline site')}
        </button>
        {status === 'running' && progress && (
          <span className="muted">
            {progress.label} ({progress.current}/{progress.total})
          </span>
        )}
        {status === 'done' && failed.length === 0 && <span className="muted">{t('Done.')}</span>}
        {status === 'done' && failed.length > 0 && (
          <span className="form-error">{t('Done, but couldn\'t render:')} {failed.join(', ')}.</span>
        )}
      </div>
    </div>
  )
}
