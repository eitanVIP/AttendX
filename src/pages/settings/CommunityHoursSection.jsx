import { useState } from 'react'
import MoveButtons from '../../components/MoveButtons'
import { useCommunitySettings } from '../../lib/firestore-hooks'
import { movedTo } from '../../lib/calc'
import { setCommunitySettings } from '../../lib/actions'
import { t } from '../../lib/i18n'
import IconButton, { TrashIcon } from '../../components/IconButton'
import { swapNeighbours } from './rows'

export default function CommunityHoursSection({ teamId }) {
  const { settings, loading } = useCommunitySettings(teamId)
  const [hoursTarget, setHoursTarget] = useState('')
  const [types, setTypes] = useState([])
  const [typeInput, setTypeInput] = useState('')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  // Community settings load asynchronously (independently of the team doc
  // that's already ready by the time this page mounts), so syncing local
  // state on every settings change would either show a flash of empty
  // defaults or clobber in-progress edits. Sync exactly once, the first
  // time real data arrives for this team - and again if the admin switches
  // teams while on this page.
  // (Done during render rather than in an effect, so the form never shows
  // one frame of empty defaults first.)
  const [syncedFor, setSyncedFor] = useState(null)
  if (!loading && syncedFor !== teamId) {
    setSyncedFor(teamId)
    setHoursTarget(settings.hoursTarget || '')
    setTypes(settings.types || [])
  }

  function addType() {
    const trimmed = typeInput.trim()
    if (!trimmed || types.includes(trimmed)) return
    setTypes([...types, trimmed])
    setTypeInput('')
  }

  function renameType(index, newValue) {
    setTypes(types.map((tx, i) => (i === index ? newValue : tx)))
  }

  function removeType(index) {
    setTypes(types.filter((_, i) => i !== index))
  }

  function moveType(index, direction) {
    setTypes(swapNeighbours(types, (_, i) => i === index, direction))
  }

  function moveTypeTo(index, toIndex) {
    setTypes(movedTo(types, index, toIndex))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setSaving(true)
    setSaved(false)
    const cleanTypes = types.map((tx) => tx.trim()).filter(Boolean)
    await setCommunitySettings(teamId, { hoursTarget: Number(hoursTarget) || 0, types: cleanTypes })
    setSaving(false)
    setSaved(true)
  }

  return (
    <div className="settings-section">
      <h2>{t('Community hours')}</h2>
      <p className="muted" style={{ marginBottom: 12 }}>
        {t('Hours each student needs, and the types of community work they can log. Edit a type in place or remove it with ×.')}
      </p>
      <p className="muted" style={{ marginBottom: 12 }}>
        {t('Students log hours from the Community Hours tab of student sign-in.')}
      </p>
      <form className="card form-card" onSubmit={handleSubmit} style={{ maxWidth: 420 }}>
        <label>
          {t('Required hours per student')}
          <input
            type="number"
            min="0"
            step="0.5"
            value={hoursTarget}
            onChange={(e) => setHoursTarget(e.target.value)}
          />
        </label>

        <label style={{ marginTop: 10 }}>{t('Community types')}</label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {types.length === 0 && <span className="muted">{t('None yet')}</span>}
          {types.map((tx, i) => (
            <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <MoveButtons
                onUp={() => moveType(i, -1)}
                onDown={() => moveType(i, 1)}
                canUp={i > 0}
                canDown={i < types.length - 1}
                index={i}
                count={types.length}
                onMoveTo={(toIndex) => moveTypeTo(i, toIndex)}
                label={t('community type')}
              />
              <input
                value={tx}
                onChange={(e) => renameType(i, e.target.value)}
                style={{ fontSize: 13, padding: '5px 8px', flex: 1, minWidth: 0 }}
              />
              <IconButton icon={TrashIcon} label={t('Remove {tx}', { tx })} onClick={() => removeType(i)} danger />
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <input
            value={typeInput}
            onChange={(e) => setTypeInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addType()
              }
            }}
            placeholder={t('e.g. Outreach')}
            style={{ fontSize: 13, padding: '5px 8px' }}
          />
          <button type="button" className="secondary" onClick={addType} style={{ fontSize: 13, padding: '5px 10px' }}>
            {t('Add')}
          </button>
        </div>

        <div className="form-actions" style={{ marginTop: 10 }}>
          {saved && <span className="muted">{t('Saved.')}</span>}
          <button type="submit" disabled={saving}>
            {saving ? t('Saving…') : t('Save')}
          </button>
        </div>
      </form>
    </div>
  )
}
