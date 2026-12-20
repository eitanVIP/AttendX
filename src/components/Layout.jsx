import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Logo from './Logo'
import LangToggle from './LangToggle'
import { t } from '../lib/i18n'
import { COMMIT, versionLabel } from '../lib/appVersion'

// Pages that belong together share one top tab (a `children` list); the
// pages themselves keep their own routes, so links and bookmarks still work.
// Parts: physical stock - lending holds it, a system claims it, an order
// restocks it. Progress: what students have completed.
const links = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/students', label: 'Students' },
  { to: '/sessions', label: 'Attendance' },
  { to: '/tasks', label: 'Tasks' },
  { to: '/competition', label: 'Competition' },
  { to: '/batteries', label: 'Batteries' },
  {
    label: 'Parts',
    children: [
      { to: '/inventory', label: 'Inventory' },
      { to: '/orders', label: 'Orders' },
      { to: '/borrowing', label: 'Borrowing' },
      { to: '/systems', label: 'Systems' },
    ],
  },
  {
    label: 'Progress',
    children: [
      { to: '/trainings', label: 'Trainings' },
      { to: '/certifications', label: 'Certifications' },
      { to: '/community', label: 'Community' },
    ],
  },
  { to: '/settings', label: 'Settings' },
  { to: '/guide', label: 'Guide' },
]

const pageMatches = (page, pathname) => (page.end ? pathname === page.to : pathname.startsWith(page.to))

// The page of this group the URL is on, if any.
const activeChild = (group, pathname) => group.children?.find((c) => pageMatches(c, pathname))

// A group's top tab opens the sub-tab you were last on, falling back to its
// first one. Stored per browser; the nav works fine without it.
const lastKey = (group) => `attendx.nav.${group.label}`
function groupTarget(group) {
  try {
    const saved = localStorage.getItem(lastKey(group))
    if (group.children.some((c) => c.to === saved)) return saved
  } catch {
    // storage unavailable (private window etc.) - just open the first tab
  }
  return group.children[0].to
}

export default function Layout() {
  const { team, memberships } = useAuth()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const location = useLocation()
  const headerRef = useRef(null)

  // Sticky page toolbars (see .page-toolbar) sit right below the sticky
  // header, and each table's own header row sticks right below whichever
  // of those the current page has - all three heights vary (wrapping,
  // font metrics, whether a page even has a toolbar/filter row), so
  // they're measured rather than hardcoded, same pattern as the accent
  // colour var in AuthContext. --sticky-top is the combined header +
  // toolbar height table headers use; --header-h (just the header) is what
  // the toolbar itself sticks to.
  //
  // The toolbar is watched via MutationObserver rather than a ref, because
  // every page that has one renders a loading placeholder (no toolbar in
  // the DOM at all) until its Firestore data arrives, and route changes
  // swap in a different page under the same Layout instance - a plain
  // effect keyed on the route would measure too early and never notice it
  // showing up moments later.
  useEffect(() => {
    const header = headerRef.current
    let toolbarObserver = null
    let currentToolbar = null

    // Exact (fractional) heights: offsetHeight rounds, and a header that is
    // really 64.67px tall left a sliver between it and a toolbar placed at
    // 65px, where the rows scrolling underneath showed through. On a phone
    // the toolbar scrolls away with the page (see .page-toolbar in
    // index.css), so it only counts toward --sticky-top while it is sticky.
    function measure() {
      const headerH = header.getBoundingClientRect().height
      const toolbarSticky = currentToolbar && getComputedStyle(currentToolbar).position === 'sticky'
      // The toolbar sits 1px up under the header (see .page-toolbar), so it ends 1px sooner too.
      const toolbarH = toolbarSticky ? currentToolbar.getBoundingClientRect().height - 1 : 0
      document.documentElement.style.setProperty('--header-h', `${headerH}px`)
      document.documentElement.style.setProperty('--sticky-top', `${headerH + toolbarH}px`)
    }

    function syncToolbar() {
      const el = document.querySelector('.page-toolbar')
      if (el === currentToolbar) return
      toolbarObserver?.disconnect()
      currentToolbar = el
      if (el) {
        toolbarObserver = new ResizeObserver(measure)
        toolbarObserver.observe(el)
      }
      measure()
    }

    const headerObserver = new ResizeObserver(measure)
    headerObserver.observe(header)
    // Crossing the phone breakpoint turns the toolbar sticky or not without
    // necessarily changing its size, so the observers above wouldn't notice.
    const phone = window.matchMedia('(max-width: 640px)')
    phone.addEventListener('change', measure)

    const bodyObserver = new MutationObserver(syncToolbar)
    bodyObserver.observe(document.querySelector('.app-main'), { childList: true, subtree: true })
    syncToolbar()

    return () => {
      headerObserver.disconnect()
      phone.removeEventListener('change', measure)
      bodyObserver.disconnect()
      toolbarObserver?.disconnect()
    }
  }, [])

  useEffect(() => {
    const pages = links.flatMap((l) => l.children || [l])
    const current = pages.find((p) => pageMatches(p, location.pathname))
    document.title = current ? `AttendX | ${t(current.label)}` : 'AttendX'

    const group = links.find((l) => activeChild(l, location.pathname))
    if (group) {
      try {
        localStorage.setItem(lastKey(group), activeChild(group, location.pathname).to)
      } catch {
        // ignore - remembering the last sub-tab is only a convenience
      }
    }
  }, [location.pathname])

  const currentGroup = links.find((l) => activeChild(l, location.pathname))

  return (
    <div className="app-shell">
      <header className="app-header" ref={headerRef}>
        <button className="nav-toggle" aria-label={t('Open menu')} onClick={() => setDrawerOpen(true)}>
          <span />
          <span />
          <span />
        </button>
        <div className="brand">
          <Link to="/" className="brand-logo-link" title={t('Dashboard')}>
            <Logo />
          </Link>
          <Link to="/teams" className="brand-team" title={t('Switch teams')}>
            {team?.name || team?.id}
            {memberships.length > 1 ? ` (+${memberships.length - 1})` : ''}
          </Link>
        </div>
        <nav className="main-nav">
          {links.map((l) =>
            l.children ? (
              <Link key={l.label} to={groupTarget(l)} className={currentGroup === l ? 'active' : ''}>
                {t(l.label)}
              </Link>
            ) : (
              <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => (isActive ? 'active' : '')}>
                {t(l.label)}
              </NavLink>
            )
          )}
        </nav>
        <LangToggle />
        {currentGroup && (
          <nav className="sub-nav" aria-label={t('{label} pages', { label: t(currentGroup.label) })}>
            {currentGroup.children.map((c) => (
              <NavLink key={c.to} to={c.to} className={({ isActive }) => (isActive ? 'active' : '')}>
                {t(c.label)}
              </NavLink>
            ))}
          </nav>
        )}
      </header>

      <div
        className={`nav-drawer-overlay ${drawerOpen ? 'open' : ''}`}
        onClick={() => setDrawerOpen(false)}
        inert={drawerOpen ? undefined : true}
      >
        <nav className="nav-drawer" onClick={(e) => e.stopPropagation()}>
          <div className="nav-drawer-header">
            <Link to="/" className="brand-logo-link" onClick={() => setDrawerOpen(false)}>
              <Logo />
            </Link>
            <button className="nav-drawer-close" aria-label={t('Close menu')} onClick={() => setDrawerOpen(false)}>
              &times;
            </button>
          </div>
          {links.map((l) =>
            l.children ? (
              <div key={l.label} className="nav-drawer-group">
                <span className="nav-drawer-group-label">{t(l.label)}</span>
                {l.children.map((c) => (
                  <NavLink
                    key={c.to}
                    to={c.to}
                    className={({ isActive }) => (isActive ? 'active' : '')}
                    onClick={() => setDrawerOpen(false)}
                  >
                    {t(c.label)}
                  </NavLink>
                ))}
              </div>
            ) : (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                className={({ isActive }) => (isActive ? 'active' : '')}
                onClick={() => setDrawerOpen(false)}
              >
                {t(l.label)}
              </NavLink>
            )
          )}
          <p className="nav-drawer-version">
            {t('Version {when}', { when: versionLabel() })}
            {COMMIT && <span className="muted"> · {COMMIT}</span>}
          </p>
        </nav>
      </div>

      <main className="app-main">
        <Outlet />
      </main>
    </div>
  )
}
