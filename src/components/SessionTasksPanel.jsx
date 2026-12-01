import { useState } from 'react'
import FormPanel from './FormPanel'
import SessionTaskPicker from './SessionTaskPicker'
import { formatDate } from '../lib/calc'
import { sessionTitle } from '../lib/sessionTitle'
import { t } from '../lib/i18n'

// "Tasks done" for one meeting, from the row's Tasks button: the same picker
// the meeting form uses. Only records them on the session; the tasks keep
// their own status. Like the other panels it keeps its state while it closes
// and restarts from the session each time it opens.
export default function SessionTasksPanel({ open, session, tasks, statuses, onClose, onSave }) {
  const [chosen, setChosen] = useState([])
  const [wasOpen, setWasOpen] = useState(false)

  if (open && !wasOpen) {
    setWasOpen(true)
    setChosen(session?.tasksDone || [])
  } else if (!open && wasOpen) {
    setWasOpen(false)
  }

  return (
    <FormPanel
      open={open}
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault()
        onSave(chosen)
      }}
    >
      <h2>{t('Tasks done')}</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        {session ? sessionTitle(session, t) : ''} · {session ? formatDate(session.date) : ''}
      </p>

      <SessionTaskPicker tasks={tasks} statuses={statuses} value={chosen} onChange={setChosen} />

      <div className="form-actions">
        <button type="button" className="secondary" onClick={onClose}>
          {t('Cancel')}
        </button>
        <button type="submit">{t('Save')}</button>
      </div>
    </FormPanel>
  )
}
