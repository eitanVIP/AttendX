import { useMemo, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import FormPanel from '../components/FormPanel'
import NoDivisionsNotice from '../components/NoDivisionsNotice'
import MoveButtons from '../components/MoveButtons'
import DataTable from '../components/DataTable'
import PhoneSessionList from '../components/PhoneSessionList'
import SessionTasksPanel from '../components/SessionTasksPanel'
import SessionTaskPicker from '../components/SessionTaskPicker'
import usePhone from '../lib/usePhone'
import { useAllAttendance, useSessions, useStudents } from '../lib/firestore-hooks'
import { ATTENDANCE_STATUSES, formatDate, isSessionRelevantToStudent, movedWithinGroup, swappedRows, todayISO } from '../lib/calc'
import { addSession, clearAttendance, createPendingTasks, deleteSession, reorderDocs, setAttendance, setSessionTasks, updateSession } from '../lib/actions'
import { db } from '../firebase'
import { useTaskData } from '../lib/tasks'
import { tasksDoneLabel } from '../lib/sessionTasks'
import { sessionTitle } from '../lib/sessionTitle'
import { rememberForm, withLastValues } from '../lib/formMemory'
import { t } from '../lib/i18n'
import { dataLabel } from '../lib/dataLabels'

const emptyForm = { date: todayISO(), name: '', targetDivision: 'all', notes: '', optional: false, nameFromTasks: false, tasksDone: [], nameEn: '' }

const STATUS_LABELS = { present: 'Present', late: 'Late', absent: 'Absent', excused: 'Excused' }

export default function Sessions() {
  const { team } = useAuth()
  const { data: sessions, loading } = useSessions(team?.id)
  const { data: students, loading: studentsLoading } = useStudents(team)
  const { data: attendance, loading: attLoading } = useAllAttendance(team?.id)
  const [divisionFilter, setDivisionFilter] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(emptyForm)
  // The session whose "Tasks done" panel is open. Kept after it closes so the
  // panel can fade out still showing it.
  const [tasksSession, setTasksSession] = useState(null)
  const [tasksOpen, setTasksOpen] = useState(false)
  const { tasks, statuses: taskStatuses } = useTaskData(db, team?.id, null)

  const divisions = useMemo(() => team?.divisions || [], [team])

  const statusBySessionAndStudent = useMemo(() => {
    const map = {}
    for (const r of attendance) {
      map[`${r.sessionId}_${r.studentId}`] = r.status
    }
    return map
  }, [attendance])

  const visible = useMemo(() => {
    if (!divisionFilter) return sessions
    return sessions.filter(
      (s) => !s.targetDivision || s.targetDivision === 'all' || s.targetDivision === divisionFilter,
    )
  }, [sessions, divisionFilter])

  // Group by division so there's always a clear heading over each block of
  // rows - mirrors the Trainings page layout for consistency. Inactive
  // students stay in as dimmed columns so their attendance can still be
  // recorded (and, under the attendance minimum, recover).
  const groups = useMemo(() => {
    const byDivision = new Map()
    for (const s of visible) {
      const key = s.targetDivision && s.targetDivision !== 'all' ? s.targetDivision : null
      if (!byDivision.has(key)) byDivision.set(key, [])
      byDivision.get(key).push(s)
    }
    const knownKeys = divisionFilter ? [divisionFilter] : divisions
    const orphanKeys = [...byDivision.keys()].filter((k) => k !== null && !knownKeys.includes(k))
    const order = [...knownKeys, ...orphanKeys, null]
    return order
      .filter((key, i) => order.indexOf(key) === i && byDivision.has(key))
      .map((key) => ({
        title: key ? dataLabel(key) : t('General (all students)'),
        sessions: byDivision.get(key),
        columnStudents: key ? students.filter((s) => s.divisions.includes(key)) : students,
      }))
  }, [visible, divisions, divisionFilter, students])

  // Tasks typed in the picker that did not exist yet are created here, as the
  // meeting is saved (in the first status, and the meeting's division when it
  // has one), so a cancelled form leaves no stray tasks behind.
  const makeTasks = (entries, division) => createPendingTasks(team.id, entries, { statusId: taskStatuses[0].id, division })

  async function handleSubmit(e) {
    e.preventDefault()
    const data = { ...form, tasksDone: await makeTasks(form.tasksDone, form.targetDivision) }
    if (editingId) {
      updateSession(team.id, editingId, data)
    } else {
      rememberForm('sessions', form, ['name', 'notes'])
      addSession(team.id, data)
    }
    setShowForm(false)
  }

  function startEdit(session) {
    setForm({
      date: session.date || todayISO(),
      name: session.name || '',
      targetDivision: session.targetDivision || 'all',
      notes: session.notes || '',
      optional: !!session.optional,
      nameFromTasks: !!session.nameFromTasks,
      nameEn: session.nameEn || '',
      tasksDone: session.tasksDone || [],
    })
    setEditingId(session.id)
    setShowForm(true)
  }

  async function handleDelete(session) {
    if (!confirm(t('Delete this session and its attendance records?'))) return
    await deleteSession(team.id, session)
  }

  function openTasks(session) {
    setTasksSession(session)
    setTasksOpen(true)
  }

  async function saveTasks(entries) {
    setSessionTasks(team.id, tasksSession, await makeTasks(entries, tasksSession.targetDivision))
    setTasksOpen(false)
  }

  async function handleStatusChange(session, student, next) {
    if (next) await setAttendance(team.id, session, student, next)
    else await clearAttendance(team.id, session, student)
  }

  // Swaps with the neighbour within the group's rows; the full collection
  // is what gets renumbered.
  function move(groupSessions, index, direction) {
    const neighbour = groupSessions[index + direction]
    if (!neighbour) return
    reorderDocs(team.id, 'sessions', swappedRows(sessions, groupSessions[index].id, neighbour.id))
  }

  function moveTo(groupSessions, index, toIndex) {
    reorderDocs(team.id, 'sessions', movedWithinGroup(sessions, groupSessions, groupSessions[index].id, toIndex))
  }

  if (loading || studentsLoading || attLoading) return <div className="page-loading">{t('Loading sessions…')}</div>

  return (
    <div className="page">
      <div className="page-toolbar">
        <div className="page-header">
          <h1>{t('Attendance')}</h1>
          <button
            onClick={() => {
              setEditingId(null)
              setForm(withLastValues('sessions', emptyForm))
              setShowForm(true)
            }}
          >
            {t('+ New session')}
          </button>
        </div>

        <NoDivisionsNotice team={team} />

        <div className="filter-row">
          <button className={!divisionFilter ? 'chip active' : 'chip'} onClick={() => setDivisionFilter('')}>
            {t('All ({n})', { n: sessions.length })}
          </button>
          {divisions.map((d) => (
            <button
              key={d}
              className={divisionFilter === d ? 'chip active' : 'chip'}
              onClick={() => setDivisionFilter(d)}
            >
              {dataLabel(d)} ({sessions.filter((s) => s.targetDivision === d).length})
            </button>
          ))}
        </div>
      </div>

      <FormPanel open={showForm} onClose={() => setShowForm(false)} onSubmit={handleSubmit}>
        <h2>{editingId ? t('Edit session') : t('New session')}</h2>
        <div className="form-grid">
          <label>
            {t('Date')}
            <input
              type="date"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              required
            />
          </label>
          <label>
            {t('Description')}
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder={t('e.g. Weekly meeting')}
              required={!form.nameFromTasks}
            />
          </label>
          <label>
            {t('English description (optional)')}
            <input value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} />
          </label>
          <label>
            {t('Applies to')}
            <select
              value={form.targetDivision}
              onChange={(e) => setForm({ ...form, targetDivision: e.target.value })}
            >
              <option value="all">{t('Everyone')}</option>
              {divisions.map((d) => (
                <option key={d} value={d}>
                  {dataLabel(d)}
                </option>
              ))}
            </select>
          </label>
          <div className="span-2">
            <div className="session-tasks-title">{t('Tasks done (optional)')}</div>
            <SessionTaskPicker tasks={tasks} statuses={taskStatuses} value={form.tasksDone} onChange={(tasksDone) => setForm({ ...form, tasksDone })} />
          </div>
          <label className="span-2" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              style={{ width: 'auto' }}
              checked={form.nameFromTasks}
              onChange={(e) => setForm({ ...form, nameFromTasks: e.target.checked })}
            />
            {t('Name it after the main tasks done (the ones tagged below)')}
          </label>
          <p className="span-2 muted" style={{ margin: 0 }}>
            {t('Shown as:')} <strong>{sessionTitle(form, t)}</strong>
          </p>
          <label className="span-2" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              style={{ width: 'auto' }}
              checked={form.optional}
              onChange={(e) => setForm({ ...form, optional: e.target.checked })}
            />
            {t('Optional meeting (everyone counts as excused unless marked present)')}
          </label>
          <label className="span-2">
            {t('Notes')}
            <input
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder={t('e.g. Guest speaker, ran short')}
            />
          </label>
        </div>
        <div className="form-actions">
          <button type="button" className="secondary" onClick={() => setShowForm(false)}>
            {t('Cancel')}
          </button>
          <button type="submit">{editingId ? t('Save') : t('Create')}</button>
        </div>
      </FormPanel>

      <SessionTasksPanel
        open={tasksOpen}
        session={tasksSession}
        tasks={tasks}
        statuses={taskStatuses}
        onClose={() => setTasksOpen(false)}
        onSave={saveTasks}
      />

      {groups.map((group) => (
        <SessionGroupTable
          key={group.title}
          title={group.title}
          sessions={group.sessions}
          students={group.columnStudents}
          statusBySessionAndStudent={statusBySessionAndStudent}
          onEdit={startEdit}
          onTasks={openTasks}
          onDelete={handleDelete}
          onMove={(index, direction) => move(group.sessions, index, direction)}
          onMoveTo={(index, toIndex) => moveTo(group.sessions, index, toIndex)}
          onStatusChange={handleStatusChange}
        />
      ))}
      {groups.length === 0 && <p className="muted">{t('No sessions yet.')}</p>}
    </div>
  )
}

function SessionGroupTable({
  title,
  sessions,
  students,
  statusBySessionAndStudent,
  onEdit,
  onTasks,
  onDelete,
  onMove,
  onMoveTo,
  onStatusChange,
}) {
  const phone = usePhone()
  const columns = useMemo(
    () => [
      {
        key: 'session',
        header: t('Session'),
        sticky: 'left',
        // See ProductTable.jsx's Name column for why this needs to be
        // explicit and high, not left at its default.
        stickyPriority: 2000,
        nowrap: true,
        cell: (session) => (
          <>
            <strong>{sessionTitle(session, t)}</strong>
            {session.optional && <span className="optional-badge">{t('Optional')}</span>}
            <div className="muted">{formatDate(session.date)}</div>
            {session.notes && (
              <div className="muted session-notes" title={session.notes}>
                {session.notes}
              </div>
            )}
            {session.tasksDone?.length > 0 && (
              <div className="muted session-notes" title={session.tasksDone.map((tk) => tk.title).join(', ')}>
                {tasksDoneLabel(session.tasksDone.length)}
              </div>
            )}
          </>
        ),
      },
      ...students.map((s) => ({
        key: `student-${s.id}`,
        header: s.active ? s.fullName : <span title={t('Inactive')}>{s.fullName}</span>,
        headerAlign: 'center',
        align: 'center',
        nowrap: true,
        // An even grid: every student column the same width, sharing
        // whatever the frozen session/actions columns leave over.
        spread: true,
        className: s.active ? undefined : 'col-inactive',
        cell: (session) => {
          if (!isSessionRelevantToStudent(session, s)) return <span className="muted">–</span>
          const status = statusBySessionAndStudent[`${session.id}_${s.id}`]
          // Optional meeting: nobody is marked absent, a blank cell is an
          // automatic excuse (it never counts against anyone).
          const options = session.optional ? ATTENDANCE_STATUSES.filter((st) => st === 'present' || st === 'late' || (st === 'absent' && status === 'absent')) : ATTENDANCE_STATUSES
          return (
            <select
              className={`status-cell-select ${status ? `status-badge-${status}` : session.optional ? 'status-badge-excused' : ''}`}
              value={status || ''}
              onChange={(e) => onStatusChange(session, s, e.target.value || null)}
            >
              <option value="">{session.optional ? t('Excused') : '–'}</option>
              {options.map((st) => (
                <option key={st} value={st}>
                  {t(STATUS_LABELS[st])}
                </option>
              ))}
            </select>
          )
        },
      })),
      {
        key: 'actions',
        header: '',
        sticky: 'right',
        nowrap: true,
        cell: (session, { index }) => (
          <div className="row-actions">
            <MoveButtons
              onUp={() => onMove(index, -1)}
              onDown={() => onMove(index, 1)}
              canUp={index > 0}
              canDown={index < sessions.length - 1}
              index={index}
              count={sessions.length}
              onMoveTo={(toIndex) => onMoveTo(index, toIndex)}
              label="session"
            />
            <button className="link-btn" onClick={() => onTasks(session)}>
              {t('Tasks')}
            </button>
            <button className="link-btn" onClick={() => onEdit(session)}>
              {t('Edit')}
            </button>
            <button className="link-btn danger" onClick={() => onDelete(session)}>
              {t('Delete')}
            </button>
          </div>
        ),
      },
    ],
    [students, statusBySessionAndStudent, onStatusChange, onMove, onMoveTo, onEdit, onTasks, onDelete, sessions.length]
  )

  return (
    <>
      <h2>{title}</h2>
      {phone ? (
        // A phone gets one card per session (tap to mark each student) instead
        // of the grid with a column per student. Computers keep the grid.
        <PhoneSessionList
          sessions={sessions}
          students={students}
          statusBySessionAndStudent={statusBySessionAndStudent}
          onStatusChange={onStatusChange}
          onEdit={onEdit}
          onTasks={onTasks}
          onDelete={onDelete}
        />
      ) : (
        <DataTable columns={columns} rows={sessions} rowClassName={(session) => (session.optional ? 'row-optional' : '')} />
      )}
    </>
  )
}
