import { lazy } from 'react'

// Pages (and Settings' tabs) are separate files, downloaded the first time
// they're opened. Their names change with every deploy, so a phone that kept
// the app open since before a deploy can ask for a file that no longer
// exists - and the page fails to open ("Something went wrong on this page").
// When that happens the app reloads itself once, which picks up the new
// version; if the file still can't be loaded after that, the error shows as
// before. The flag lives in sessionStorage so it is per tab and resets when
// any page loads fine again.
const RELOADED_KEY = 'attendx.reloadedForNewVersion'

function readFlag() {
  try {
    return sessionStorage.getItem(RELOADED_KEY) === '1'
  } catch {
    return true // storage unavailable: never risk a reload loop
  }
}

function writeFlag(on) {
  try {
    if (on) sessionStorage.setItem(RELOADED_KEY, '1')
    else sessionStorage.removeItem(RELOADED_KEY)
  } catch {
    // ignore
  }
}

// Reloads once to get the new version. Returns false when it already did.
export function reloadForNewVersion() {
  if (readFlag()) return false
  writeFlag(true)
  window.location.reload()
  return true
}

// A page's loader with the reload-once rule above (exported for the tests).
export function reloadingLoader(load) {
  return () =>
    load().then(
      (module) => {
        writeFlag(false)
        return module
      },
      (error) => {
        // Never settles: the page is about to reload.
        if (reloadForNewVersion()) return new Promise(() => {})
        throw error
      }
    )
}

export function lazyPage(load) {
  return lazy(reloadingLoader(load))
}
