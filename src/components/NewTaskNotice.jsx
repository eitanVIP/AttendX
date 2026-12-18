import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { t } from '../lib/i18n'
import { taskTitle } from '../lib/dataLabels'
import { markTasksSeen, onTasksSeen, readSeen, unseenTasks } from '../lib/newTasks'

// "New task for you" at the top of every student page, when a task lead or
// admin gave this student a task since they last looked on this device. It
// updates live, so it also appears while the app is open. "Show" opens the
// Tasks tab; either button marks the tasks as seen.
export default function NewTaskNotice({ teamId, studentId, tasks, statuses, loading }) {
  const [seen, setSeen] = useState(() => readSeen(globalThis.localStorage, teamId, studentId))
  const navigate = useNavigate()

  useEffect(() => {
    const reload = () => setSeen(readSeen(globalThis.localStorage, teamId, studentId))
    reload()
    return onTasksSeen(reload)
  }, [teamId, studentId])

  // A device's first look: everything the student already has counts as seen.
  useEffect(() => {
    if (loading || seen !== null || !teamId || !studentId) return
    markTasksSeen(teamId, studentId, tasks.filter((x) => x.assigneeId === studentId).map((x) => x.id))
  }, [loading, seen, tasks, teamId, studentId])

  const fresh = loading ? [] : unseenTasks(tasks, statuses, studentId, seen)
  if (fresh.length === 0) return null

  const dismiss = () => markTasksSeen(teamId, studentId, fresh.map((x) => x.id))
  return (
    <div className="new-task-bar" role="status">
      <span className="new-task-bar-icon" aria-hidden="true">
        📋
      </span>
      <span className="new-task-bar-text">
        {fresh.length === 1 ? t('New task for you: "{title}"', { title: taskTitle(fresh[0]) }) : t('{n} new tasks for you', { n: fresh.length })}
      </span>
      <button
        type="button"
        onClick={() => {
          dismiss()
          navigate('/my-tasks')
        }}
      >
        {t('Show')}
      </button>
      <button type="button" className="link-btn" aria-label={t('Close')} onClick={dismiss}>
        &times;
      </button>
    </div>
  )
}
