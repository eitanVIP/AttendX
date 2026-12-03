import { useState } from 'react'
import { setMatchChecklists } from '../lib/actions'
import { DEFAULT_MATCH_CHECKLISTS, MATCH_SECTIONS, SECTION_LABELS } from '../lib/matches'
import { t } from '../lib/i18n'
import IconButton, { TrashIcon } from './IconButton'

const newId = () => `c-${Math.random().toString(36).slice(2, 9)}`

// Where the team decides what is on the mechanical, electrical and software
// checklists that every match goes through (see lib/matches.js). It starts from
// a built-in list for each; add what is missing and remove what does not apply
// to your robot. The change applies to every match, the ones already ticked
// included (a match that was approved keeps its own record of what was open).
export default function MatchChecklistsEditor({ teamId, templates }) {
  const [draft, setDraft] = useState(() => Object.fromEntries(MATCH_SECTIONS.map((s) => [s, [...templates[s]]])))
  const [adding, setAdding] = useState({ mechanical: '', electrical: '', software: '' })
  const [status, setStatus] = useState('')

  const edit = (next) => {
    setDraft(next)
    setStatus('')
  }

  function addItem(section) {
    const text = adding[section].trim()
    if (!text) return
    edit({ ...draft, [section]: [...draft[section], { id: newId(), text }] })
    setAdding({ ...adding, [section]: '' })
  }

  async function handleSave() {
    setStatus('saving')
    try {
      await setMatchChecklists(teamId, draft)
      setStatus('saved')
    } catch {
      setStatus('failed')
    }
  }

  function handleReset() {
    if (!confirm(t('Go back to the built-in checklists? Items you added are removed.'))) return
    edit(Object.fromEntries(MATCH_SECTIONS.map((s) => [s, [...DEFAULT_MATCH_CHECKLISTS[s]]])))
  }

  return (
    <div>
      <p className="muted">
        {t('These are the checklists every match goes through. Add what is missing and remove what does not apply to your robot, then Save.')}
      </p>
      <div className="settings-columns">
        {MATCH_SECTIONS.map((section) => (
          <div key={section} className="settings-section">
            <h2>
              {t(SECTION_LABELS[section])} <span className="muted">{draft[section].length}</span>
            </h2>
            <ul className="check-edit-list">
              {draft[section].map((item) => (
                <li key={item.id}>
                  <span>{t(item.text)}</span>
                  <IconButton icon={TrashIcon} label={t('Remove')} onClick={() => edit({ ...draft, [section]: draft[section].filter((x) => x.id !== item.id) })} danger />
                </li>
              ))}
              {draft[section].length === 0 && <li className="muted">{t('Nothing on this checklist.')}</li>}
            </ul>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                value={adding[section]}
                placeholder={t('Add an item…')}
                onChange={(e) => setAdding({ ...adding, [section]: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addItem(section)
                  }
                }}
                style={{ flex: 1, minWidth: 0 }}
              />
              <button type="button" className="secondary" onClick={() => addItem(section)}>
                {t('Add')}
              </button>
            </div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 12 }}>
        <button type="button" onClick={handleSave} disabled={status === 'saving'}>
          {status === 'saving' ? t('Saving…') : t('Save')}
        </button>
        <button type="button" className="secondary" onClick={handleReset}>
          {t('Back to the built-in lists')}
        </button>
        {status === 'saved' && <span className="muted">{t('Saved.')}</span>}
        {status === 'failed' && <span className="form-error">{t('Could not save - try again.')}</span>}
      </div>
    </div>
  )
}
