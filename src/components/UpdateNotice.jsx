import { useEffect, useState } from 'react'
import { isFirstLoadAfterUpdate, liveVersionDiffers, versionLabel } from '../lib/appVersion'
import { t } from '../lib/i18n'

// Worked out once per page load (not per render), so the "updated" note shows
// on the first load of a new version only.
const UPDATED_ON_THIS_LOAD = isFirstLoadAfterUpdate()
const SHOW_UPDATED_MS = 8000

// Tells people which version they are on, at the top of the page:
// - "AttendX was updated": the first time a phone opens a new version.
// - "A new version is ready" with an Update button: a deploy arrived while the
//   app was open (the service worker took over, see main.jsx); the page still
//   runs the old version until it is reloaded.
export default function UpdateNotice() {
  const [updated, setUpdated] = useState(UPDATED_ON_THIS_LOAD)
  // `npm run dev` has no service worker, so a new version never arrives there:
  // ?previewUpdateBar shows the bar to look at. Removed from the real build.
  const [newVersionReady, setNewVersionReady] = useState(
    () => import.meta.env.DEV && new URLSearchParams(window.location.search).has('previewUpdateBar')
  )

  useEffect(() => {
    if (!updated) return
    const timer = setTimeout(() => setUpdated(false), SHOW_UPDATED_MS)
    return () => clearTimeout(timer)
  }, [updated])

  useEffect(() => {
    const sw = navigator.serviceWorker
    if (!sw) return
    // A worker taking over a page it wasn't already controlling is just the
    // first install, not a new version.
    // And the first open after a deploy loads the new page straight from the
    // server, then sees the new worker take over a moment later - so the live
    // version is checked first, and the bar only shows when it really differs.
    const hadWorker = !!sw.controller
    const onChange = () => {
      if (!hadWorker) return
      liveVersionDiffers().then((differs) => {
        if (differs) setNewVersionReady(true)
      })
    }
    sw.addEventListener('controllerchange', onChange)
    return () => sw.removeEventListener('controllerchange', onChange)
  }, [])

  if (newVersionReady) {
    return (
      <div className="update-bar" role="status">
        <span>{t('A new version of AttendX is ready.')}</span>
        <button type="button" onClick={() => window.location.reload()}>
          {t('Update')}
        </button>
      </div>
    )
  }
  if (updated) {
    return (
      <div className="update-bar update-bar-done" role="status">
        <span>
          ✓ {t('AttendX was updated to the latest version ({when}).', { when: versionLabel() })}
        </span>
        <button type="button" className="link-btn" aria-label={t('Close')} onClick={() => setUpdated(false)}>
          &times;
        </button>
      </div>
    )
  }
  return null
}
