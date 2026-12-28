import { activeMentors, mentorValue } from '../lib/mentors'
import { t } from '../lib/i18n'

// The people in an "Assignee" picker: students, then mentors under their own
// heading (no headings while the team has no mentors). `current` is the picked
// value, so a mentor who was removed still shows on a task they have.
export default function AssigneeOptions({ students, mentors = [], current = '' }) {
  const shown = [...activeMentors(mentors), ...mentors.filter((m) => m.removed && mentorValue(m.id) === current)]
  const studentOptions = students.map((s) => (
    <option key={s.id} value={s.id}>
      {s.fullName}
    </option>
  ))
  if (shown.length === 0) return studentOptions
  return (
    <>
      <optgroup label={t('Students')}>{studentOptions}</optgroup>
      <optgroup label={t('Mentors')}>
        {shown.map((m) => (
          <option key={m.id} value={mentorValue(m.id)}>
            {m.name}
          </option>
        ))}
      </optgroup>
    </>
  )
}
