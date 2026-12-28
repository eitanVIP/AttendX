import { Suspense, useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { t } from '../../lib/i18n'
import { lazyPage } from '../../lib/lazyPage'
import TeamSection from './TeamSection'
import AttendancePlansSection from './AttendancePlansSection'
import CodesSection from './CodesSection'
import MentorsSection from './MentorsSection'
import SiteAccountsSection from './SiteAccountsSection'

// The Team tab opens first, so it comes with the page; the others are loaded
// the first time they're opened.
const ProductsTab = lazyPage(() => import('./ProductsTab'))
const ScheduleTab = lazyPage(() => import('./ScheduleTab'))
const AccountTab = lazyPage(() => import('./AccountTab'))

// The page is split into tabs so it isn't one long scroll of a dozen
// sections. The open tab lives in the URL hash (/settings#products), so a
// link can point straight at one and a reload keeps your place.
const SETTINGS_TABS = [
  { id: 'team', label: 'Team' },
  { id: 'products', label: 'Products' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'account', label: 'Account & data' },
]

function tabFromHash() {
  const id = window.location.hash.slice(1)
  return SETTINGS_TABS.some((tx) => tx.id === id) ? id : 'team'
}

export default function Settings() {
  const { team } = useAuth()
  const [tab, setTab] = useState(tabFromHash)

  // Following a /settings#products link while already on Settings changes
  // only the hash, which doesn't remount the page.
  useEffect(() => {
    const onHashChange = () => setTab(tabFromHash())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  function selectTab(id) {
    setTab(id)
    window.history.replaceState(null, '', `#${id}`)
  }

  // A tab's sections are mounted the first time it is opened - so opening
  // Settings only starts the Team tab's listeners - and then stay mounted,
  // just hidden: a section's unsaved edits (rows typed into Suppliers, a
  // half-edited division) survive switching tabs instead of being thrown away.
  const [visited, setVisited] = useState(() => [tab])
  if (!visited.includes(tab)) setVisited([...visited, tab])

  const lazyTab = (id, Tab) =>
    visited.includes(id) && (
      <div className="settings-columns" hidden={tab !== id}>
        <Suspense fallback={<div className="page-loading">{t('Loading…')}</div>}>
          <Tab team={team} />
        </Suspense>
      </div>
    )

  return (
    <div className="page">
      <div className="page-header">
        <h1>{t('Team settings')}</h1>
      </div>

      <div className="settings-tabs" role="tablist">
        {SETTINGS_TABS.map((tx) => (
          <button
            key={tx.id}
            type="button"
            role="tab"
            aria-selected={tab === tx.id}
            className={tab === tx.id ? 'settings-tab active' : 'settings-tab'}
            onClick={() => selectTab(tx.id)}
          >
            {t(tx.label)}
          </button>
        ))}
      </div>

      <div className="settings-columns" hidden={tab !== 'team'}>
        <TeamSection team={team} />
        <AttendancePlansSection team={team} />
        <MentorsSection team={team} />
        <CodesSection team={team} />
        <SiteAccountsSection team={team} />
      </div>
      {lazyTab('products', ProductsTab)}
      {lazyTab('schedule', ScheduleTab)}
      {lazyTab('account', AccountTab)}
    </div>
  )
}
