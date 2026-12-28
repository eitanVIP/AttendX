import { Fragment, useState } from 'react'
import TaskCalendar from './TaskCalendar'
import TaskStats from './TaskStats'
import TaskWorkload from './TaskWorkload'
import TaskProjects from './TaskProjects'
import TaskTimeline from './TaskTimeline'
import SeasonGantt from './SeasonGantt'
import MentorTag from './MentorTag'
import TaskWeek from './TaskWeek'
import usePhone from '../lib/usePhone'
import { TASK_PRIORITIES, checklistProgress, divisionColor, isOverdue, nestTasks, repeatLabel, sortTasks, sortTasksByDate, statusColor, statusOf, taskDateLabel, waitingOn } from '../lib/tasks'
import { avatarColor, initials } from '../lib/avatar'
import { isMentorTask, isTaken, ownerName } from '../lib/mentors'
import { startStatusId } from '../lib/studentTasks'
import { todayISO } from '../lib/calc'
import { t } from '../lib/i18n'
import { dataLabel, taskTitle } from '../lib/dataLabels'

const PRIORITY_NAME = Object.fromEntries(TASK_PRIORITIES.map((p) => [p.id, p.name]))

// Small marks for a task's checklist progress, repeat and comments.
function TaskExtras({ task }) {
  const { done, total } = checklistProgress(task)
  const comments = (task.comments || []).length
  if (!total && !task.repeat && !comments && !task.doneRequested) return null
  return (
    <span style={{ display: 'inline-flex', gap: 8 }}>
      {total > 0 && <span title={t('Checklist')}>☑ {done}/{total}</span>}
      {task.repeat && <span title={repeatLabel(task)}>🔁</span>}
      {comments > 0 && <span title={t('Comments')}>💬 {comments}</span>}
      {task.doneRequested && <span style={{ color: 'var(--warn-text)' }}>✋ {t('Awaiting approval')}</span>}
    </span>
  )
}

// The "+ Add task" box at the bottom of a column: type a title, press Enter.
function QuickAdd({ onAdd }) {
  const [title, setTitle] = useState('')
  function add() {
    if (!title.trim()) return
    onAdd(title.trim())
    setTitle('')
  }
  return (
    <div className="quick-add">
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') add()
        }}
        placeholder={t('+ Add task')}
        aria-label={t('Add a task here')}
        style={{ width: '100%', marginTop: 4, fontSize: 13, padding: '5px 8px' }}
      />
      <button type="button" className="quick-add-btn" onClick={add}>
        {t('Add')}
      </button>
    </div>
  )
}

// The round badge of who has a task (initials on their own colour), or an
// empty dashed circle when nobody has it yet.
export function Avatar({ name, size = 26 }) {
  if (!name) return <span className="task-avatar task-avatar-empty" style={{ width: size, height: size }} title={t('Unassigned')} aria-label={t('Unassigned')} />
  return (
    <span className="task-avatar" style={{ width: size, height: size, background: avatarColor(name), fontSize: size * 0.4 }} title={name}>
      {initials(name)}
    </span>
  )
}

// A coloured flag for a high or low priority (normal shows none), as in Todoist.
function PriorityFlag({ priority }) {
  if (priority !== 'high' && priority !== 'low') return null
  const label = t(PRIORITY_NAME[priority])
  return (
    <svg className={`task-flag task-flag-${priority}`} viewBox="0 0 16 16" width="14" height="14" role="img" aria-label={label}>
      <title>{label}</title>
      <path d="M3 1.5v13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M3.8 2.2h8.4l-2 3.3 2 3.3H3.8z" fill="currentColor" />
    </svg>
  )
}

// The date of a task as a small chip: red once it is late, orange on the day.
function DueChip({ task, overdue, today }) {
  const when = taskDateLabel(task)
  if (!when) return null
  const cls = overdue ? 'task-due task-due-late' : task.dueDate === today ? 'task-due task-due-today' : 'task-due'
  return (
    <span className={cls}>
      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
        <rect x="2" y="3" width="12" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      {when}
    </span>
  )
}

// A Todoist subtask's name often means little without the task it belongs to.
function PartOf({ task }) {
  if (!task.parentTitle) return null
  return (
    <div className="muted" style={{ fontSize: 12 }}>
      {t('Part of: {title}', { title: task.parentTitle })}
    </div>
  )
}

// Folds a task's subtasks away and back.
function SubtaskToggle({ count, open, onToggle }) {
  return (
    <button type="button" className="link-btn task-subtasks-toggle" aria-expanded={open} onClick={onToggle}>
      <span className="task-subtasks-arrow" aria-hidden="true">
        ▾
      </span>
      {t('Subtasks ({n})', { n: count })}
    </button>
  )
}

function TaskCard({ task, nested = false, students, mentors, statuses, divisions, allTasks, partsWaiting = [], canMove, showStatusSelect, moveOptions, ownId, onRequestDone, onApprove, onReject, onMove, onOpen, onTake, today }) {
  const assigneeName = ownerName(task, students, mentors)
  const status = statusOf(task, statuses)
  const overdue = isOverdue(task, statuses, today)
  const waiting = waitingOn(task, allTasks, statuses)
  const { done: stepsDone, total: steps } = checklistProgress(task)
  const comments = (task.comments || []).length
  const mine = !!ownId && task.assigneeId === ownId
  const startId = mine && !task.doneRequested ? startStatusId(task, statuses) : ''
  // A card shows the title, who and when, and only the things that need a
  // look (waiting, blocked, awaiting approval). The rest - description, links,
  // project, system, comments - is one click away in the task itself.
  return (
    <div
      className={`task-card${status.done ? ' task-card-done' : ''}${mine ? ' task-card-mine' : ''}`}
      draggable={canMove}
      onDragStart={(e) => e.dataTransfer.setData('text/plain', task.id)}
      style={{ cursor: canMove ? 'grab' : 'default' }}
    >
      <div className="task-card-title">
        <PriorityFlag priority={task.priority} />
        {onOpen ? (
          <button type="button" className="link-btn" onClick={() => onOpen(task)}>
            {taskTitle(task)}
          </button>
        ) : (
          <strong>{taskTitle(task)}</strong>
        )}
      </div>
      {!nested && <PartOf task={task} />}

      {(waiting.length > 0 || partsWaiting.length > 0 || (task.blockedReason && status.blocked) || task.doneRequested) && (
        <div className="task-card-alerts">
          {waiting.length > 0 && <div className="task-alert">🔒 {t('Waiting on {names}', { names: waiting.map((w) => taskTitle(w)).join(', ') })}</div>}
          {partsWaiting.length > 0 && (
            <div className="task-alert">
              🛒 {t('Waiting for parts:')} {partsWaiting.map((p) => p.name).join(', ')}
            </div>
          )}
          {task.blockedReason && status.blocked && <div className="task-alert">⛔ {task.blockedReason}</div>}
          {task.doneRequested && <div className="task-alert task-alert-warn">✋ {t('Awaiting approval')}</div>}
        </div>
      )}

      {steps > 0 && (
        <div className="task-progress" title={t('Checklist')}>
          <div className="task-progress-bar">
            <span style={{ width: `${Math.round((stepsDone / steps) * 100)}%` }} />
          </div>
          <span>
            {stepsDone}/{steps}
          </span>
        </div>
      )}

      <div className="task-card-foot">
        <div className="task-card-meta">
          <DueChip task={task} overdue={overdue} today={today} />
          {task.division && (
            <span className="task-tag" style={{ '--tag': divisionColor(task.division, divisions) }}>
              {dataLabel(task.division)}
            </span>
          )}
          {isMentorTask(task) && (
            <>
              <span className="task-meta-icon">{assigneeName}</span>
              <MentorTag />
            </>
          )}
          {task.leadName && (
            <span className="task-meta-icon" title={t('Responsible')}>
              👤 {task.leadName}
            </span>
          )}
          {task.repeat && (
            <span className="task-meta-icon" title={repeatLabel(task)}>
              🔁
            </span>
          )}
          {comments > 0 && (
            <span className="task-meta-icon" title={t('Comments')}>
              💬 {comments}
            </span>
          )}
        </div>
        <Avatar name={assigneeName} />
      </div>

      {canMove && showStatusSelect && (
        <select
          value={status.id}
          onChange={(e) => onMove(task, e.target.value)}
          aria-label={t('Status of {title}', { title: taskTitle(task) })}
          className="task-status-select"
          style={{ '--status': statusColor(status, statuses) }}
        >
          {moveOptions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      )}
      {task.doneRequested && onApprove && (
        <div className="task-card-actions">
          <button type="button" onClick={() => onApprove(task)}>
            {t('Approve done')}
          </button>
          <button type="button" className="secondary" onClick={() => onReject(task)}>
            {t('Send back')}
          </button>
        </div>
      )}
      {mine && !onApprove && !status.done && (
        <div className="task-card-actions">
          {startId && (
            <button type="button" onClick={() => onMove(task, startId)}>
              {t('Start working')}
            </button>
          )}
          <button type="button" className={task.doneRequested || startId ? 'secondary' : ''} onClick={() => onRequestDone(task, !task.doneRequested)}>
            {task.doneRequested ? t('Cancel finish request') : t('Request done')}
          </button>
        </div>
      )}
      {onTake && !isTaken(task) && !status.done && (
        <div className="task-card-actions">
          <button type="button" className="task-take-btn" onClick={() => onTake(task)}>
            {t('✋ Take this task')}
          </button>
        </div>
      )}
    </div>
  )
}

// One column per status (drag a card to another to change its status, or use
// the select on it) or a plain list. `canMove` is who may change a status;
// `onOpen` is set only for people who may edit the task's details.
export default function TaskBoard({ tasks, allTasks = tasks, statuses, students, mentors = [], divisions = [], weekStartsOn = 0, view, canMove, onMove, onOpen, onSchedule, onAssign, ownId, onRequestDone, onApprove, onReject, onQuickAdd, onTake, season, partsFor = () => [] }) {
  const [overStatus, setOverStatus] = useState(null)
  const [overUnassign, setOverUnassign] = useState(false)
  const phone = usePhone()
  const [phoneStatus, setPhoneStatus] = useState(null)
  const [folded, setFolded] = useState([])
  const today = todayISO()
  const sorted = sortTasks(tasks)
  // Admins and task leads move any task anywhere. An assignee (ownId) moves
  // only their own unfinished tasks, and never into a finished status here -
  // they ask for approval instead.
  const canMoveTask = (t) => canMove || (!!ownId && t.assigneeId === ownId && !statusOf(t, statuses).done)
  const moveOptions = canMove ? statuses : statuses.filter((s) => !s.done)
  const subtaskToggle = ({ task, subtasks }) => (
    <SubtaskToggle count={subtasks.length} open={!folded.includes(task.id)} onToggle={() => setFolded((ids) => (ids.includes(task.id) ? ids.filter((id) => id !== task.id) : [...ids, task.id]))} />
  )
  // A column's cards, with subtasks in the same column under their main task.
  const cardsOf = (column) => nestTasks(column, statuses).map((node) => cardTree(node, false))
  function cardTree(node, nested) {
    const { task, subtasks } = node
    return (
      <Fragment key={task.id}>
        <TaskCard task={task} nested={nested} students={students} mentors={mentors} statuses={statuses} divisions={divisions} allTasks={allTasks} partsWaiting={partsFor(task)} canMove={canMoveTask(task)} showStatusSelect={phone} moveOptions={moveOptions} ownId={ownId} onRequestDone={onRequestDone} onApprove={onApprove} onReject={onReject} onMove={onMove} onOpen={onOpen} onTake={onTake} today={today} />
        {subtasks.length > 0 && (
          <div className="task-subtasks">
            {subtaskToggle(node)}
            {!folded.includes(task.id) && subtasks.map((sub) => cardTree(sub, true))}
          </div>
        )}
      </Fragment>
    )
  }

  const legend = divisions.length > 0 && (
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 10, fontSize: 13 }}>
      {divisions.map((d) => (
        <span key={d} style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: divisionColor(d, divisions) }} />
          {dataLabel(d)}
        </span>
      ))}
    </div>
  )

  // Drop a task here to take its assignee off (cards and calendar chips both work).
  const unassignZone = onAssign && (
    <div
      className="muted task-dnd-hint"
      onDragOver={(e) => {
        e.preventDefault()
        setOverUnassign(true)
      }}
      onDragLeave={() => setOverUnassign(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOverUnassign(false)
        const raw = e.dataTransfer.getData('text/plain')
        let id = raw
        try {
          id = JSON.parse(raw).id ?? raw
        } catch {
          // a plain task id from a board card
        }
        const task = tasks.find((t) => t.id === id)
        if (task && isTaken(task)) onAssign(task, '')
      }}
      style={{
        padding: '6px 10px',
        marginBottom: 10,
        borderRadius: 8,
        border: '1px dashed var(--border)',
        fontSize: 13,
        background: overUnassign ? 'var(--accent-soft)' : 'transparent',
      }}
    >
      {t('Unassigned - drop a task here to take its assignee off')}
    </div>
  )

  if (view === 'season') return <SeasonGantt events={season || []} />

  if (view === 'timeline') return <TaskTimeline tasks={tasks} allTasks={allTasks} statuses={statuses} students={students} mentors={mentors} divisions={divisions} onOpen={onOpen} />

  if (view === 'week') return <TaskWeek tasks={tasks} statuses={statuses} students={students} mentors={mentors} divisions={divisions} weekStartsOn={weekStartsOn} onOpen={onOpen} onAssign={onAssign} />

  if (view === 'projects') return <TaskProjects tasks={tasks} statuses={statuses} />

  if (view === 'workload') return <TaskWorkload tasks={tasks} statuses={statuses} students={students} />

  if (view === 'stats') return <TaskStats tasks={tasks} statuses={statuses} students={students} mentors={mentors} divisions={divisions} />

  if (view === 'calendar') {
    return (
      <>
        {legend}
        {unassignZone}
        <TaskCalendar tasks={tasks} allTasks={allTasks} statuses={statuses} students={students} mentors={mentors} divisions={divisions} weekStartsOn={weekStartsOn} onOpen={onOpen} onSchedule={onSchedule} />
      </>
    )
  }

  if (view === 'list') {
    // Under their main task whatever their own status is; the main task's
    // status decides the group.
    const nodes = nestTasks(sortTasksByDate(tasks), statuses)
    const withSubtasks = (node, depth = 0) => [{ node, depth }, ...node.subtasks.flatMap((sub) => withSubtasks(sub, depth + 1))]
    const visible = (node, depth = 0) => [{ node, depth }, ...(folded.includes(node.task.id) ? [] : node.subtasks.flatMap((sub) => visible(sub, depth + 1)))]
    return (
      <>
      {legend}
      <div className="card phone-cards-wrap task-list-wrap" style={{ overflowX: 'auto' }}>
        <table className="phone-cards task-list" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'start' }}>
              <th>{t('Task')}</th>
              <th>{t('Assignee')}</th>
              <th>{t('Status')}</th>
              <th>{t('Division')}</th>
              <th>{t('Priority')}</th>
              <th>{t('Dates')}</th>
            </tr>
          </thead>
          <tbody>
            {statuses.flatMap((group) => {
              const main = nodes.filter((n) => statusOf(n.task, statuses).id === group.id)
              if (main.length === 0) return []
              const rows = main.flatMap((n) => visible(n))
              const color = statusColor(group, statuses)
              return [
                <tr key={'g-' + group.id} className="task-group-row" style={{ '--status': color }}>
                  <td colSpan={6}>
                    <span className="task-group-name">{group.name}</span> <span className="task-column-count">{main.flatMap((n) => withSubtasks(n)).length}</span>
                  </td>
                </tr>,
                ...rows.map(({ node, depth }) => {
              const { task } = node
              const owner = ownerName(task, students, mentors)
              const overdue = isOverdue(task, statuses, today)
              const status = statusOf(task, statuses)
              return (
                <tr key={task.id} className={depth ? 'task-row task-row-sub' : 'task-row'} style={{ '--status': color, '--depth': depth }}>
                  <td className="task-row-title">
                    {onOpen ? (
                      <button type="button" className="link-btn" style={{ padding: 0 }} onClick={() => onOpen(task)}>
                        {taskTitle(task)}
                      </button>
                    ) : (
                      taskTitle(task)
                    )}
                    {depth === 0 && <PartOf task={task} />}
                    {node.subtasks.length > 0 && <div>{subtaskToggle(node)}</div>}
                    <div className="muted" style={{ fontSize: 12 }}>
                      <TaskExtras task={task} />
                    </div>
                    {waitingOn(task, allTasks, statuses).length > 0 && (
                      <div style={{ fontSize: 12, color: 'var(--danger)' }}>🔒 {t('Waiting on {names}', { names: waitingOn(task, allTasks, statuses).map((w) => taskTitle(w)).join(', ') })}</div>
                    )}
                    {partsFor(task).length > 0 && (
                      <div style={{ fontSize: 12, color: 'var(--danger)' }}>🛒 {t('Waiting for parts:')} {partsFor(task).map((p) => p.name).join(', ')}</div>
                    )}
                  </td>
                  <td data-label={t('Assignee')}>
                    <span className="task-owner">
                      <Avatar name={owner} size={24} />
                      <span>{owner}</span>
                      {isMentorTask(task) && <MentorTag />}
                    </span>
                    {onTake && !isTaken(task) && !status.done && (
                      <button type="button" className="task-take-btn task-take-inline" onClick={() => onTake(task)}>
                        {t('✋ Take this task')}
                      </button>
                    )}
                  </td>
                  <td data-label={t('Status')} className="task-status-cell">
                    {canMoveTask(task) ? (
                      <select
                        value={status.id}
                        onChange={(e) => onMove(task, e.target.value)}
                        aria-label={t('Status of {title}', { title: taskTitle(task) })}
                        className="task-status-pill"
                        style={{ '--status': statusColor(status, statuses) }}
                      >
                        {moveOptions.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="task-status-pill" style={{ '--status': statusColor(status, statuses) }}>
                        {status.name}
                      </span>
                    )}
                  </td>
                  <td data-label={t('Division')}>
                    {task.division ? (
                      <span className="task-tag" style={{ '--tag': divisionColor(task.division, divisions) }}>
                        {dataLabel(task.division)}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td data-label={t('Priority')}>
                    <span className={`task-priority task-priority-${task.priority || 'normal'}`}>{t(PRIORITY_NAME[task.priority] || 'Normal')}</span>
                  </td>
                  <td data-label={t('Dates')}>{taskDateLabel(task) ? <DueChip task={task} overdue={overdue} today={today} /> : '—'}</td>
                </tr>
              )
            }),
              ]
            })}
            {tasks.length === 0 && (
              <tr>
                <td colSpan={6} className="muted">
                  {t('No tasks.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      </>
    )
  }

  if (phone) {
    // A phone gets a tab per status (with its count) and just that status's
    // cards, instead of columns to swipe through. Change a card's status with
    // the select on it.
    const active = statuses.find((s) => s.id === phoneStatus) || statuses[0]
    const inStatus = (s) => sorted.filter((t) => statusOf(t, statuses).id === s.id)
    const column = inStatus(active)
    return (
      <>
        {legend}
        <div className="task-status-tabs" role="tablist" aria-label={t('Status')}>
          {statuses.map((s) => (
            <button key={s.id} type="button" role="tab" aria-selected={s.id === active.id} className={s.id === active.id ? 'chip active' : 'chip'} onClick={() => setPhoneStatus(s.id)}>
              <span className="task-status-dot" style={{ background: statusColor(s, statuses) }} />
              {s.name} <span className="task-status-count">{inStatus(s).length}</span>
            </button>
          ))}
        </div>
        <div className="task-phone-column">
          {cardsOf(column)}
          {column.length === 0 && <div className="muted task-phone-empty">{t('Nothing in {name}.', { name: active.name })}</div>}
          {onQuickAdd && <QuickAdd onAdd={(title) => onQuickAdd(title, active.id)} />}
        </div>
      </>
    )
  }

  return (
    <>
    {legend}
    {unassignZone}
    <div className="task-columns">
      {statuses.map((status) => {
        const column = sorted.filter((t) => statusOf(t, statuses).id === status.id)
        return (
          <div
            key={status.id}
            className="task-column"
            onDragOver={canMove || ownId ? (e) => { e.preventDefault(); setOverStatus(status.id) } : undefined}
            onDragLeave={canMove || ownId ? () => setOverStatus(null) : undefined}
            onDrop={
              canMove || ownId
                ? (e) => {
                    e.preventDefault()
                    setOverStatus(null)
                    const task = tasks.find((t) => t.id === e.dataTransfer.getData('text/plain'))
                    if (task && canMoveTask(task) && statusOf(task, statuses).id !== status.id) onMove(task, status.id)
                  }
                : undefined
            }
            style={{ '--status': statusColor(status, statuses) }}
            data-over={overStatus === status.id || undefined}
          >
            <div className="task-column-head">
              <span className="task-column-name">{status.name}</span>
              <span className="task-column-count">{column.length}</span>
            </div>
            {cardsOf(column)}
            {column.length === 0 && <div className="task-column-empty">{t('Nothing here')}</div>}
            {onQuickAdd && <QuickAdd onAdd={(title) => onQuickAdd(title, status.id)} />}
          </div>
        )
      })}
    </div>
    </>
  )
}
