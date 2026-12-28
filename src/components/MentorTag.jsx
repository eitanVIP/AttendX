import { t } from '../lib/i18n'

// The small mark next to a mentor's name on a task.
export default function MentorTag() {
  return (
    <span className="task-tag" style={{ '--tag': 'var(--accent)' }}>
      {t('Mentor')}
    </span>
  )
}
