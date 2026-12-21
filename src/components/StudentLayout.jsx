import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Navigate, Outlet } from 'react-router-dom'
import { useStudentAuth } from '../context/StudentAuthContext'
import Logo from './Logo'
import LangToggle from './LangToggle'
import { t } from '../lib/i18n'
import { COMMIT, versionLabel } from '../lib/appVersion'
import { communityDb } from '../firebase'
import { dueSoon, useTaskData } from '../lib/taskData'
import { todayISO } from '../lib/calc/dates'
import NewTaskNotice from './NewTaskNotice'

const links = [
  { to: '/log-hours', label: 'Community Hours' },
  { to: '/request-order', label: 'Request Order' },
  { to: '/my-systems', label: 'My Systems' },
  { to: '/my-tasks', label: 'Tasks' },
  { to: '/my-batteries', label: 'Batteries' },
  { to: '/my-profile', label: 'My Profile' },
  { to: '/streaks', label: 'Streaks' },
  { to: '/help', label: 'Guide' },
]

// The student equivalent of Layout.jsx (the admin shell) - same header/
// nav/drawer markup and CSS classes for a consistent look, just with the
// student tabs instead of the admin's, and "Log out" clearing the
// student session (see StudentAuthContext) instead of the real Firebase
// Auth one. Needs BOTH a verified team and a chosen student - either
// missing sends back to /student-login, which shows whichever of its two
// steps is still needed.
export default function StudentLayout() {
  const { verified, studentId, student, restoring, changeStudent, logout } = useStudentAuth()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const headerRef = useRef(null)

  // A badge on the Tasks tab: this student's own unfinished tasks that are
  // overdue or due within 3 days. Only their own tasks are read.
  const { tasks: ownTasks, statuses: taskStatuses, loading: tasksLoading } = useTaskData(communityDb, studentId ? verified?.teamId : null, studentId)
  const dueTasks = studentId ? dueSoon(ownTasks, taskStatuses, studentId, todayISO(), 3) : []
  const anyOverdue = dueTasks.some((t) => (t.dueDate || t.startDate) < todayISO())
  const badge = (to) =>
    to === '/my-tasks' && dueTasks.length > 0 ? (
      <span className={`nav-badge ${anyOverdue ? 'nav-badge-late' : ''}`} title={t('Overdue or due in the next 3 days')}>
        {dueTasks.length}
      </span>
    ) : null

  // My Profile's tables (see StudentProfileView) use DataTable just like
  // the admin pages do, and that reads --sticky-top off
  // document.documentElement - a GLOBAL property, not scoped to whichever
  // shell is mounted. Layout.jsx sets it to the admin header's (taller,
  // toolbar-inclusive) height and never clears it on unmount, so without
  // this, a client-side navigation from an admin page into the student area
  // left that stale value in place and pinned My Profile's table headers at
  // the wrong offset - this remeasures for the student header's own height
  // the moment this shell mounts. No .page-toolbar-equivalent to add here
  // (student pages never render one), unlike Layout.jsx's version.
  useEffect(() => {
    const header = headerRef.current
    if (!header) return
    function measure() {
      const headerH = header.getBoundingClientRect().height // exact, see Layout.jsx
      document.documentElement.style.setProperty('--header-h', `${headerH}px`)
      document.documentElement.style.setProperty('--sticky-top', `${headerH}px`)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(header)
    measure()
    return () => observer.disconnect()
  }, [])

  if (restoring) return <div className="page-loading">{t('Signing in…')}</div>

  if (!verified || !studentId) return <Navigate to="/student-login" replace />

  return (
    <div className="app-shell">
      <header className="app-header" ref={headerRef}>
        <button className="nav-toggle" aria-label={t('Open menu')} onClick={() => setDrawerOpen(true)}>
          <span />
          <span />
          <span />
        </button>
        <div className="brand">
          <Link to="/log-hours" className="brand-logo-link" title={t('Community Hours')}>
            <Logo />
          </Link>
          {verified.teamName && <span className="brand-team brand-team-name">{verified.teamName}</span>}
          <Link to="/student-login" className="brand-team" onClick={changeStudent} title={t('Not you? Change student')}>
            {student?.fullName}
          </Link>
        </div>
        <nav className="main-nav">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} className={({ isActive }) => (isActive ? 'active' : '')}>
              {t(l.label)}
              {badge(l.to)}
            </NavLink>
          ))}
        </nav>
        <LangToggle />
        <button className="logout-btn" onClick={logout}>
          {t('Log out')}
        </button>
      </header>

      <div
        className={`nav-drawer-overlay ${drawerOpen ? 'open' : ''}`}
        onClick={() => setDrawerOpen(false)}
        inert={drawerOpen ? undefined : true}
      >
        <nav className="nav-drawer" onClick={(e) => e.stopPropagation()}>
          <div className="nav-drawer-header">
            <Link to="/log-hours" className="brand-logo-link" onClick={() => setDrawerOpen(false)}>
              <Logo />
            </Link>
            <button className="nav-drawer-close" aria-label={t('Close menu')} onClick={() => setDrawerOpen(false)}>
              &times;
            </button>
          </div>
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              className={({ isActive }) => (isActive ? 'active' : '')}
              onClick={() => setDrawerOpen(false)}
            >
              {t(l.label)}
              {badge(l.to)}
            </NavLink>
          ))}
          {/* On a phone the header has no room for Log out (see index.css), so it is here. */}
          <button
            type="button"
            className="nav-drawer-logout"
            onClick={() => {
              setDrawerOpen(false)
              logout()
            }}
          >
            {t('Log out')}
          </button>
          <p className="nav-drawer-version">
            {t('Version {when}', { when: versionLabel() })}
            {COMMIT && <span className="muted"> · {COMMIT}</span>}
          </p>
        </nav>
      </div>

      <main className="app-main">
        {studentId && verified?.teamId && <NewTaskNotice teamId={verified.teamId} studentId={studentId} tasks={ownTasks} statuses={taskStatuses} loading={tasksLoading} />}
        <Outlet />
      </main>
    </div>
  )
}
