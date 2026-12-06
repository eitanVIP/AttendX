import { useState } from 'react'
import FormPanel from '../../components/FormPanel'
import DataTable from '../../components/DataTable'
import { useEvents } from '../../lib/firestore-hooks'
import { formatDate, todayISO } from '../../lib/calc'
import { addEvent, deleteEvent, updateEvent } from '../../lib/actions'
import { t } from '../../lib/i18n'
import IconButton, { PencilIcon, TrashIcon } from '../../components/IconButton'

const emptyEvent = { name: '', date: '' }

export default function EventsSection({ teamId }) {
  const { data: events } = useEvents(teamId)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(emptyEvent)
  const today = todayISO()

  function startNew() {
    setEditingId(null)
    setForm(emptyEvent)
    setShowForm(true)
  }

  function startEdit(event) {
    setEditingId(event.id)
    setForm({ name: event.name, date: event.date })
    setShowForm(true)
  }

  function handleSubmit(e) {
    e.preventDefault()
    if (editingId) updateEvent(teamId, editingId, form, events.find((e) => e.id === editingId))
    else addEvent(teamId, form)
    setShowForm(false)
  }

  async function handleDelete(event) {
    if (!confirm(t('Delete "{name}"?', { name: event.name }))) return
    await deleteEvent(teamId, event)
  }

  const columns = [
    { key: 'name', header: t('Event'), spread: true, cell: (event) => event.name },
    { key: 'date', header: t('Date'), cellClassName: 'muted', cell: (event) => formatDate(event.date) },
    {
      key: 'actions',
      header: '',
      cell: (event) => (
        <div className="row-actions">
          <IconButton icon={PencilIcon} label={t('Edit')} onClick={() => startEdit(event)} />
          <IconButton icon={TrashIcon} label={t('Delete')} onClick={() => handleDelete(event)} danger />
        </div>
      ),
    },
  ]

  return (
    <div className="settings-section">
      <h2>{t('Events')}</h2>
      <p className="muted">
        {t('Upcoming events count down on the dashboard; past ones stay here until deleted.')}
      </p>
      <DataTable cards
        columns={columns}
        rows={events}
        rowClassName={(event) => (event.date < today ? 'row-inactive' : '')}
        emptyMessage={t('No events yet.')}
        style={{ maxWidth: 560 }}
      />
      <button type="button" className="secondary" onClick={startNew}>
        {t('+ Add event')}
      </button>

      <FormPanel open={showForm} onClose={() => setShowForm(false)} onSubmit={handleSubmit}>
        <h2>{editingId ? t('Edit event') : t('New event')}</h2>
        <div className="form-grid">
          <label className="span-2">
            {t('Name')}
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder={t('e.g. Kickoff')}
              required
            />
          </label>
          <label>
            {t('Date')}
            <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required />
          </label>
        </div>
        <div className="form-actions">
          <button type="button" className="secondary" onClick={() => setShowForm(false)}>
            {t('Cancel')}
          </button>
          <button type="submit">{editingId ? t('Save') : t('Add')}</button>
        </div>
      </FormPanel>
    </div>
  )
}
