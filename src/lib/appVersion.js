import { dateLocale } from './i18n'

// Which version of AttendX this is: the moment it was built (vite.config.js
// stamps it in at build time) and the commit it was built from. Shown at the
// bottom of the side menu, so anyone can see whether a phone has the latest.
/* global __APP_BUILT_AT__, __APP_COMMIT__ */
export const BUILT_AT = typeof __APP_BUILT_AT__ === 'string' ? __APP_BUILT_AT__ : ''
export const COMMIT = typeof __APP_COMMIT__ === 'string' ? __APP_COMMIT__ : ''

// "6 Dec 2026, 16:55" in the page's language and the phone's time zone.
export function versionLabel(builtAt = BUILT_AT) {
  const date = builtAt ? new Date(builtAt) : null
  if (!date || Number.isNaN(date.getTime())) return ''
  return date.toLocaleString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
}

const SEEN_KEY = 'attendx.seenVersion'

// True once, on the first load of a version that differs from the one this
// device saw before - not on a device's very first visit, when there is no
// "before". Remembers the current version as seen.
export function isFirstLoadAfterUpdate(storage = globalThis.localStorage, builtAt = BUILT_AT) {
  if (!builtAt || !storage) return false
  try {
    const seen = storage.getItem(SEEN_KEY)
    storage.setItem(SEEN_KEY, builtAt)
    return !!seen && seen !== builtAt
  } catch {
    return false
  }
}

// Whether the live site has a different version from the one this page is
// running - read from /version.json (written by the build, never from the
// offline copy). False when it can't tell (no signal, a dev server).
export async function liveVersionDiffers(fetcher = globalThis.fetch, builtAt = BUILT_AT) {
  if (!builtAt || !fetcher) return false
  try {
    const response = await fetcher('/version.json', { cache: 'no-store' })
    if (!response.ok) return false
    const live = (await response.json())?.builtAt
    return typeof live === 'string' && live !== '' && live !== builtAt
  } catch {
    return false
  }
}
