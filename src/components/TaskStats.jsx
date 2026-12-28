import { divisionColor, taskStats } from '../lib/tasks'
import { t } from '../lib/i18n'
import { mentorName } from '../lib/mentors'
import { dataLabel } from '../lib/dataLabels'

const Stat = ({ label, value }) => (
  <div className="card" style={{ padding: 10, minWidth: 110 }}>
    <div className="muted" style={{ fontSize: 12 }}>{label}</div>
    <div style={{ fontSize: 24, fontWeight: 600 }}>{value}</div>
  </div>
)

// One row per person: how much they have open, overdue and finished.
function PeopleTable({ heading, rows, empty }) {
  return (
    <div className="card" style={{ overflowX: 'auto', marginBottom: 16 }}>
      <table className="phone-cards" style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ textAlign: 'start' }}>
            <th>{heading}</th>
            <th>{t('Open')}</th>
            <th>{t('Overdue')}</th>
            <th>{t('Finished (30 days)')}</th>
            <th>{t('Finished (all)')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.name}</td>
              <td data-label={t('Open')}>{r.open}</td>
              <td data-label={t('Overdue')} style={r.overdue ? { color: 'var(--danger)' } : undefined}>{r.overdue}</td>
              <td data-label={t('Finished (30 days)')}>{r.recent}</td>
              <td data-label={t('Finished (all)')}>{r.done}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={5} className="muted">{empty}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

// The Stats view of the task board: how much is open, overdue and getting
// finished, split by week, division and student. Mentors' tasks are left out of all of that
// and have a table of their own.
export default function TaskStats({ tasks, statuses, students, mentors = [], divisions }) {
  const stats = taskStats(tasks, statuses)
  const max = Math.max(1, ...stats.weekly.map((w) => w.count))
  const peopleRows = (people, nameOf) =>
    Object.entries(people)
      .map(([id, v]) => ({ id, name: nameOf(id), ...v }))
      .sort((a, b) => b.recent - a.recent || b.open - a.open)
  const studentRows = peopleRows(stats.byStudent, (id) => students.find((s) => s.id === id)?.fullName || t('(removed student)'))
  const mentorRows = peopleRows(stats.byMentor, (id) => mentorName(id, mentors))
  const divisionRows = Object.entries(stats.byDivision).sort((a, b) => b[1].open + b[1].done - (a[1].open + a[1].done))
  return (
    <div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <Stat label={t('Open')} value={stats.open} />
        <Stat label={t('Overdue')} value={stats.overdue} />
        <Stat label={t('Finished (30 days)')} value={stats.recent} />
        <Stat label={t('Avg days to finish')} value={stats.avgDays ?? '-'} />
      </div>

      <h3>{t('Finished per week')}</h3>
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', height: 130, marginBottom: 6 }} role="img" aria-label={t('Tasks finished per week')}>
        {stats.weekly.map((w) => (
          <div key={w.start} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
            <span style={{ fontSize: 12 }}>{w.count}</span>
            <div style={{ width: '100%', height: `${(w.count / max) * 100}%`, minHeight: w.count ? 4 : 1, background: 'var(--accent)', borderRadius: 3 }} />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {stats.weekly.map((w) => (
          <span key={w.start} className="muted" style={{ flex: 1, textAlign: 'center', fontSize: 11 }}>
            {w.label}
          </span>
        ))}
      </div>

      <h3>{t('By division')}</h3>
      <div className="card" style={{ overflowX: 'auto', marginBottom: 16 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'start' }}>
              <th>{t('Division')}</th>
              <th>{t('Open')}</th>
              <th>{t('Finished')}</th>
            </tr>
          </thead>
          <tbody>
            {divisionRows.map(([name, v]) => (
              <tr key={name || 'none'}>
                <td>
                  <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: divisionColor(name, divisions), marginInlineEnd: 6 }} />
                  {name ? dataLabel(name) : t('No division')}
                </td>
                <td>{v.open}</td>
                <td>{v.done}</td>
              </tr>
            ))}
            {divisionRows.length === 0 && (
              <tr>
                <td colSpan={3} className="muted">{t('No tasks.')}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <h3>{t('By student')}</h3>
      <PeopleTable heading={t('Student')} rows={studentRows} empty={t('No assigned tasks.')} />
      {mentorRows.length > 0 && (
        <>
          <h3>{t('Mentors')}</h3>
          <p className="muted">{t('Not counted in the numbers above.')}</p>
          <PeopleTable heading={t('Mentor')} rows={mentorRows} />
        </>
      )}
    </div>
  )
}
