import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import FormPanel from '../components/FormPanel'
import NoDivisionsNotice from '../components/NoDivisionsNotice'
import DataTable from '../components/DataTable'
import { useStudents } from '../lib/firestore-hooks'
import { GRADES, activityLabel } from '../lib/calc'
import { addStudent, deleteStudent, restoreFromTrash, updateStudent } from '../lib/actions'
import { rememberForm, withLastValues } from '../lib/formMemory'
import { t } from '../lib/i18n'
import { dataLabel, gradeLabel } from '../lib/dataLabels'
import SortHeader from '../components/SortHeader'
import { nextSort, sortStudents } from '../lib/studentOrder'
import IconButton, { PencilIcon, TrashIcon } from '../components/IconButton'
import UndoBar from '../components/UndoBar'
import useUndo from '../lib/useUndo'

const emptyForm = { fullName: '', divisions: [], subdivisions: {}, grade: '', status: 'active', plan: '', notes: '', taskLead: false }

export default function Students() {
  const { team } = useAuth()
  const undoBar = useUndo()
  const { data: students, loading } = useStudents(team)
  const [filterDivision, setFilterDivision] = useState('all')
  // Which column the list is sorted by (click a heading); none = stored order.
  const [sort, setSort] = useState({ key: null, dir: 'asc' })
  const sortHeader = (label, key) => <SortHeader label={label} sortKey={key} sort={sort} onSort={(k) => setSort((current) => nextSort(current, k))} />
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState(null)
  const [formError, setFormError] = useState('')

  const divisions = team?.divisions || []
  const subdivisionsByDivision = team?.subdivisionsByDivision || {}
  const plans = team?.attendancePlans || []

  const filtered = useMemo(() => {
    const inDivision = filterDivision === 'all' ? students : students.filter((s) => s.divisions.includes(filterDivision))
    return sortStudents(inDivision, sort.key, sort.dir)
  }, [students, filterDivision, sort])

  function startEdit(student) {
    setEditingId(student.id)
    setForm({
      fullName: student.fullName || '',
      divisions: student.divisions,
      subdivisions: student.subdivisions,
      grade: student.grade || '',
      status: student.status || 'active',
      plan: student.plan || '',
      notes: student.notes || '',
      taskLead: !!student.taskLead,
    })
    setFormError('')
    setShowForm(true)
  }

  function startNew() {
    setEditingId(null)
    setForm(withLastValues('students', emptyForm))
    setFormError('')
    setShowForm(true)
  }

  function toggleDivision(d) {
    if (form.divisions.includes(d)) {
      const { [d]: _dropped, ...subdivisions } = form.subdivisions
      setForm({ ...form, divisions: form.divisions.filter((x) => x !== d), subdivisions })
    } else {
      setForm({ ...form, divisions: [...form.divisions, d] })
    }
  }

  function toggleSubdivision(d, sd) {
    const current = form.subdivisions[d] || []
    const next = current.includes(sd) ? current.filter((x) => x !== sd) : [...current, sd]
    setForm({ ...form, subdivisions: { ...form.subdivisions, [d]: next } })
  }

  // The write isn't awaited: Firestore applies it to its local cache
  // straight away, so the table already shows it on the next render -
  // awaiting the server round-trip just left the form hanging open. The
  // form's own state is left alone here and reset when it reopens, so it
  // doesn't visibly blank out mid fade-out.
  function handleSubmit(e) {
    e.preventDefault()
    if (form.divisions.length === 0) {
      setFormError(
        divisions.length === 0
          ? t('Set up divisions in Settings before adding students.')
          : t('Pick at least one division.')
      )
      return
    }
    if (editingId) {
      updateStudent(team.id, editingId, form)
    } else {
      rememberForm('students', form, 'fullName')
      addStudent(team.id, form)
    }
    setShowForm(false)
  }

  async function handleDelete(student) {
    if (!confirm(t('Remove this student? This does not delete their past attendance records.'))) return
    const entry = await deleteStudent(team.id, student)
    if (entry) undoBar.offer(t('Deleted "{name}"', { name: student.fullName }), () => restoreFromTrash(team.id, entry))
  }

  if (loading) return <div className="page-loading">{t('Loading students…')}</div>

  return (
    <div className="page">
      <UndoBar undo={undoBar.undo} onClose={undoBar.clear} />
      <div className="page-toolbar">
        <div className="page-header">
          <h1>{t('Students')}</h1>
          <button onClick={startNew}>{t('+ Add student')}</button>
        </div>

        <NoDivisionsNotice team={team} />

        <div className="filter-row">
          <button className={filterDivision === 'all' ? 'chip active' : 'chip'} onClick={() => setFilterDivision('all')}>
            {t('All ({n})', { n: students.length })}
          </button>
          {divisions.map((d) => (
            <button key={d} className={filterDivision === d ? 'chip active' : 'chip'} onClick={() => setFilterDivision(d)}>
              {dataLabel(d)} ({students.filter((s) => s.divisions.includes(d)).length})
            </button>
          ))}
        </div>
      </div>

      <FormPanel open={showForm} onClose={() => setShowForm(false)} onSubmit={handleSubmit}>
        <h2>{editingId ? t('Edit student') : t('New student')}</h2>
        <div className="form-grid">
          <label className="span-2">
            {t('Full name')}
            <input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required />
          </label>
          <div className="span-2">
            <span className="field-label">{t('Divisions')}</span>
            {divisions.length === 0 ? (
              <p className="muted" style={{ margin: '4px 0 0' }}>
                {t('None set up yet - add them in Settings first.')}
              </p>
            ) : (
              <ul className="division-picker">
                {divisions.map((d) => {
                  const inDivision = form.divisions.includes(d)
                  const subs = subdivisionsByDivision[d] || []
                  return (
                    <li key={d}>
                      <label>
                        <input type="checkbox" checked={inDivision} onChange={() => toggleDivision(d)} />
                        {dataLabel(d)}
                      </label>
                      {inDivision && subs.length > 0 && (
                        <ul className="division-picker-subs">
                          {subs.map((sd) => (
                            <li key={sd}>
                              <label>
                                <input
                                  type="checkbox"
                                  checked={(form.subdivisions[d] || []).includes(sd)}
                                  onChange={() => toggleSubdivision(d, sd)}
                                />
                                {dataLabel(sd)}
                              </label>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
          <label>
            {t('Grade')}
            <select value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })}>
              <option value="">—</option>
              {GRADES.map((g) => (
                <option key={g} value={g}>
                  {gradeLabel(g)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('Status')}
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="active">{t('Active')}</option>
              <option value="inactive">{t('Inactive')}</option>
            </select>
          </label>
          {plans.length > 0 && (
            <label>
              {t('Attendance plan')}
              <select value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value })}>
                <option value="">{plans[0].name} {t('(default)')}</option>
                {plans.slice(1).map((p) => (
                  <option key={p.name} value={p.name}>
                    {t('{name} ({n} a week)', { name: p.name, n: p.perWeek })}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="span-2">
            {t('Notes')}
            <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </label>
          <label className="span-2" style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={!!form.taskLead}
              onChange={(e) => setForm({ ...form, taskLead: e.target.checked })}
              style={{ width: 'auto' }}
            />
            {t('Task lead (can assign and move tasks)')}
          </label>
        </div>
        {formError && <p className="form-error">{formError}</p>}
        <div className="form-actions">
          <button type="button" className="secondary" onClick={() => setShowForm(false)}>
            {t('Cancel')}
          </button>
          <button type="submit">{editingId ? t('Save') : t('Add student')}</button>
        </div>
      </FormPanel>

      <DataTable cards
        columns={[
          {
            key: 'name',
            header: sortHeader(t('Name'), 'name'),
            label: t('Name'),
            sticky: 'left',
            nowrap: true,
            // See ProductTable.jsx's Name column for why this needs to be
            // explicit and high, not left at its default.
            stickyPriority: 2000,
            cell: (s) => <Link to={`/students/${s.id}`}>{s.fullName}</Link>,
          },
          { key: 'division', header: sortHeader(t('Division'), 'division'), label: t('Division'), cell: (s) => s.divisions.map((d) => dataLabel(d)).join(', ') },
          {
            key: 'subdivision',
            header: t('Subdivision'),
            cell: (s) => s.divisions.flatMap((d) => s.subdivisions[d] || []).map((sd) => dataLabel(sd)).join(', '),
          },
          { key: 'grade', header: sortHeader(t('Grade'), 'grade'), label: t('Grade'), cell: (s) => gradeLabel(s.grade) },
          ...(plans.length > 0
            ? [
                {
                  key: 'plan',
                  header: sortHeader(t('Plan'), 'plan'),
                  label: t('Plan'),
                  nowrap: true,
                  cell: (s) => (
                    <span>
                      {s.planInfo?.plan}
                      {s.planInfo?.flag && (
                        <span
                          className={`badge ${s.planInfo.flag.type === 'short' ? 'badge-warn' : 'badge-ok'}`}
                          title={s.planInfo.flag.message}
                          style={{ marginInlineStart: 6 }}
                        >
                          {s.planInfo.flag.type === 'short' ? t('Talk') : t('Move up?')}
                        </span>
                      )}
                    </span>
                  ),
                },
              ]
            : []),
          {
            key: 'status',
            header: sortHeader(t('Status'), 'status'),
            label: t('Status'),
            cell: (s) => (
              <span
                className={`badge ${s.active ? 'badge-ok' : 'badge-muted'}`}
                title={
                  s.autoInactive
                    ? t('Attendance {attendancePercent}% is under the team\'s {minAttendancePercent}% minimum', { attendancePercent: s.attendancePercent, minAttendancePercent: team.minAttendancePercent })
                    : undefined
                }
              >
                {t(activityLabel(s))}
              </span>
            ),
          },
          {
            key: 'actions',
            header: '',
            sticky: 'right',
            nowrap: true,
            cell: (s) => (
              <div className="row-actions">
                <IconButton icon={PencilIcon} label={t('Edit')} onClick={() => startEdit(s)} />
                <IconButton icon={TrashIcon} label={t('Delete')} onClick={() => handleDelete(s)} danger />
              </div>
            ),
          },
        ]}
        rows={filtered}
        rowClassName={(s) => (s.active ? '' : 'row-inactive')}
        emptyMessage={t('No students yet.')}
      />
    </div>
  )
}
