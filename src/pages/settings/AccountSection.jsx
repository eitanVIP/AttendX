import { useState } from 'react'
import Tx from '../../components/Tx'
import { useAuth } from '../../context/AuthContext'
import { t } from '../../lib/i18n'

export default function AccountSection() {
  const { user, resetPassword, logout } = useAuth()
  const [status, setStatus] = useState('') // '' | 'sending' | 'sent' | 'error'

  async function handleReset() {
    setStatus('sending')
    try {
      await resetPassword(user.email)
      setStatus('sent')
    } catch {
      setStatus('error')
    }
  }

  return (
    <div className="settings-section">
      <h2>{t('Your account')}</h2>
      <p className="muted">
        <Tx text="Signed in as {email}. Password changes go through an emailed reset link." parts={{ email: <code>{user?.email}</code> }} />
      </p>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <button type="button" className="secondary" onClick={handleReset} disabled={status === 'sending'}>
          {status === 'sending' ? t('Sending…') : t('Send password reset email')}
        </button>
        {status === 'sent' && <span className="muted">{t('Sent - check your inbox.')}</span>}
        {status === 'error' && <span className="form-error">{t('Couldn\'t send the email - try again.')}</span>}
        <button type="button" className="secondary" onClick={logout}>
          {t('Log out')}
        </button>
      </div>
    </div>
  )
}
