import { useState } from 'react'
import Tx from '../../components/Tx'
import PasswordInput, { RevealButton } from '../../components/PasswordInput'
import { updateTeam } from '../../lib/actions'
import { t } from '../../lib/i18n'

export default function CodesSection({ team }) {
  const [editing, setEditing] = useState(false)
  const [adminCode, setAdminCode] = useState('')
  const [studentCode, setStudentCode] = useState('')
  const [reveal, setReveal] = useState({ admin: false, student: false })
  const [copied, setCopied] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  function startEdit() {
    setAdminCode(team?.code || '')
    setStudentCode(team?.studentCode || '')
    setError('')
    setEditing(true)
  }

  async function copy(label, value) {
    await navigator.clipboard.writeText(value || '')
    setCopied(label)
    setTimeout(() => setCopied(''), 1500)
  }

  const studentLoginUrl = `${window.location.origin}/student-login`

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (adminCode.length < 4 || studentCode.length < 4) {
      setError(t('Both codes must be at least 4 characters.'))
      return
    }
    if (adminCode === studentCode) {
      setError(t('Admin and student codes must be different.'))
      return
    }
    setSaving(true)
    await updateTeam(team.id, { code: adminCode, studentCode })
    setSaving(false)
    setEditing(false)
  }

  return (
    <div className="settings-section">
      <h2>{t('Codes')}</h2>
      <p className="muted">
        <Tx text="The {admin} opens the full dashboard; the {student} unlocks student sign-in." parts={{ admin: <strong>{t('admin code')}</strong>, student: <strong>{t('student code')}</strong> }} />
      </p>
      <p className="muted" style={{ marginBottom: 12 }}>
        {t('Students sign in at')}{' '}
        <a href="/student-login" target="_blank" rel="noreferrer">
          {studentLoginUrl}
        </a>{' '}
        <button type="button" className="link-btn" onClick={() => copy('student-login-url', studentLoginUrl)}>
          {copied === 'student-login-url' ? t('Copied!') : t('Copy link')}
        </button>
      </p>

      {!editing ? (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 14px', maxWidth: 420 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="muted" style={{ width: 80 }}>
              {t('Admin')}
            </span>
            <code>{reveal.admin ? team?.code : '••••••••'}</code>
            <RevealButton revealed={reveal.admin} onClick={() => setReveal((r) => ({ ...r, admin: !r.admin }))} />
            <button type="button" className="link-btn" onClick={() => copy('admin', team?.code)}>
              {copied === 'admin' ? t('Copied!') : t('Copy')}
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="muted" style={{ width: 80 }}>
              {t('Student')}
            </span>
            <code>{reveal.student ? team?.studentCode : '••••••••'}</code>
            <RevealButton revealed={reveal.student} onClick={() => setReveal((r) => ({ ...r, student: !r.student }))} />
            <button type="button" className="link-btn" onClick={() => copy('student', team?.studentCode)}>
              {copied === 'student' ? t('Copied!') : t('Copy')}
            </button>
          </div>
          <div>
            <button type="button" className="secondary" onClick={startEdit}>
              {t('Change codes')}
            </button>
          </div>
        </div>
      ) : (
        <form className="card form-card" onSubmit={handleSubmit} style={{ maxWidth: 420 }}>
          <label>
            {t('Admin code')}
            <PasswordInput value={adminCode} onChange={(e) => setAdminCode(e.target.value)} minLength={4} required />
          </label>
          <label>
            {t('Student code')}
            <PasswordInput value={studentCode} onChange={(e) => setStudentCode(e.target.value)} minLength={4} required />
          </label>
          {error && <p className="form-error">{error}</p>}
          <div className="form-actions">
            <button type="button" className="secondary" onClick={() => setEditing(false)}>
              {t('Cancel')}
            </button>
            <button type="submit" disabled={saving}>
              {saving ? t('Saving…') : t('Save')}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
