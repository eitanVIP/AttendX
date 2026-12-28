import { useState } from 'react'
import IconButton, { TrashIcon } from '../../components/IconButton'
import { updateMentors } from '../../lib/actions'
import { useMentors } from '../../lib/firestore-hooks'
import { t } from '../../lib/i18n'
import { activeMentors, mergeMentors } from '../../lib/mentors'

const inputStyle = { fontSize: 13, padding: '5px 8px', flex: 1, minWidth: 0 }

// The people who can be given a task without being students (see lib/mentors.js).
export default function MentorsSection({ team }) {
  const { mentors, loading } = useMentors(team?.id)
  // The rows being edited; null while nothing was changed, so the saved list shows.
  const [draft, setDraft] = useState(null)
  const [input, setInput] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const rows = draft || activeMentors(mentors)

  function edit(next) {
    setDraft(next)
    setSaved(false)
    setError('')
  }

  // The rows with whatever is still in the "add" box as one more.
  const withInput = () => (input.trim() ? [...rows, { id: crypto.randomUUID(), name: input.trim() }] : rows)

  function add() {
    if (!input.trim()) return
    edit(withInput())
    setInput('')
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const next = withInput()
    const names = next.map((r) => r.name.trim().toLowerCase()).filter(Boolean)
    if (new Set(names).size !== names.length) {
      setError(t('Two mentors have the same name.'))
      return
    }
    setError('')
    setSaving(true)
    try {
      await updateMentors(team.id, mergeMentors(mentors, next))
      setDraft(null)
      setInput('')
      setSaved(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="settings-section">
      <h2>{t('Mentors')}</h2>
      <p className="muted" style={{ marginBottom: 12 }}>
        {t('Mentors can be given tasks, but are not students: they have no attendance or streaks and do not count in the student statistics. A mentor you remove keeps their name on the tasks they have.')}
      </p>
      <form className="card form-card" onSubmit={handleSubmit} style={{ maxWidth: 520 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rows.length === 0 && <span className="muted">{loading ? t('Loading…') : t('None yet')}</span>}
          {rows.map((r) => (
            <div key={r.id} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input value={r.name} onChange={(e) => edit(rows.map((x) => (x.id === r.id ? { ...x, name: e.target.value } : x)))} aria-label={t('Mentor name')} style={inputStyle} />
              <IconButton icon={TrashIcon} label={t('Remove {name}', { name: r.name })} onClick={() => edit(rows.filter((x) => x.id !== r.id))} danger />
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
          <input
            value={input}
            onChange={(e) => {
              setInput(e.target.value)
              setSaved(false)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                add()
              }
            }}
            placeholder={t('Mentor name')}
            aria-label={t('Add a mentor')}
            style={inputStyle}
          />
          <button type="button" className="secondary" onClick={add} style={{ fontSize: 13, padding: '5px 10px' }}>
            {t('Add')}
          </button>
        </div>
        <div className="form-actions" style={{ marginTop: 10 }}>
          {error && <span className="form-error">{error}</span>}
          {saved && <span className="muted">{t('Saved.')}</span>}
          <button type="submit" disabled={saving || loading}>
            {saving ? t('Saving…') : t('Save')}
          </button>
        </div>
      </form>
    </div>
  )
}
