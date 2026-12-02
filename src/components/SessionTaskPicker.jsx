import { useState } from 'react'
import { statusOf } from '../lib/tasks'
import { newTaskTitle, pendingTask, taskChoices, taskSnapshot } from '../lib/sessionTasks'
import { t } from '../lib/i18n'
import { taskTitle } from '../lib/dataLabels'
import IconButton, { TrashIcon } from './IconButton'

// Choose the tasks done at a meeting: the chosen ones as chips, a search box
// and the tasks that match. A name that matches no task offers "Create task",
// which adds a placeholder that becomes a real task when the meeting is saved.
// `value` is the list of chosen entries ({ id, title }, plus isNew for a
// placeholder); the parent owns it.
export default function SessionTaskPicker({ tasks, statuses, value, onChange }) {
  const [search, setSearch] = useState('')
  const choices = taskChoices(tasks, statuses, value.map((c) => c.id), search)
  const creating = newTaskTitle(search, tasks, value)

  function add(entry) {
    onChange([...value, entry])
    setSearch('')
  }

  return (
    <div className="session-task-picker">
      <div className="session-tasks-chosen">
        {value.length === 0 && <span className="muted">{t('No tasks recorded yet.')}</span>}
        {value.map((c) => (
          <span key={c.id} className="badge badge-muted">
            {taskTitle(c) || t('(untitled)')}
            {c.isNew && <em className="session-task-new"> {t('new')}</em>}{' '}
            <IconButton icon={TrashIcon} label={t('Remove {title}', { title: taskTitle(c) })} onClick={() => onChange(value.filter((x) => x.id !== c.id))} danger />
          </span>
        ))}
      </div>

      <label>
        {t('Add a task')}
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            // Enter adds the first match (or creates the typed name) instead of submitting the form.
            if (e.key !== 'Enter') return
            e.preventDefault()
            if (creating && choices.length === 0) add(pendingTask(creating))
            else if (search.trim() && choices[0]) add(taskSnapshot(choices[0]))
          }}
          placeholder={t('Search tasks, or type a new one…')}
        />
      </label>
      <div className="session-tasks-choices">
        {creating && (
          <button type="button" className="session-task-choice session-task-create" onClick={() => add(pendingTask(creating))}>
            <span>{t('+ Create task “{title}”', { title: creating })}</span>
            <span className="muted">{t('New')}</span>
          </button>
        )}
        {choices.map((task) => (
          <button key={task.id} type="button" className="session-task-choice" onClick={() => add(taskSnapshot(task))}>
            <span>{taskTitle(task)}</span>
            <span className="muted">{statusOf(task, statuses).name}</span>
          </button>
        ))}
        {choices.length === 0 && !creating && <p className="muted" style={{ margin: 0 }}>{tasks.length === 0 ? t('There are no tasks yet - type a name to create one.') : t('No other tasks match.')}</p>}
      </div>
    </div>
  )
}
