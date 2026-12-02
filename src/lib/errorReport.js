import { addDoc, collection } from 'firebase/firestore'

// When something breaks for someone using the site (a screen that crashes, an
// unexpected error), a short note about it is saved to teams/{teamId}/errors so
// the team's admins can see it in Settings and fix it - otherwise nobody finds
// out unless the person tells them. It holds the error text, the page, whether
// an admin or a student was using it and the browser; nothing they typed.

const MAX_PER_PAGE_LOAD = 5

// Noise that is not a bug in the site: a browser quirk, an extension, or the
// "new version was published" case where an old tab asks for a page file that
// no longer exists (the screen offers a reload for that).
const IGNORED = [/ResizeObserver loop/i, /^Script error\.?$/i, /dynamically imported module/i, /Importing a module script failed/i, /Loading chunk .* failed/i]

export function isIgnoredError(message) {
  return IGNORED.some((pattern) => pattern.test(message))
}

// The parts of an error that are saved, cut down to what the rules allow.
export function describeError(error) {
  return {
    message: String(error?.message || error || 'Unknown error').slice(0, 300),
    stack: String(error?.stack || '').slice(0, 1500),
  }
}

let target = null // { db, teamId, who } - set by ErrorReporter once someone is signed in
const sent = new Set()

export function setErrorTarget(next) {
  target = next
}

export async function reportError(error, source) {
  if (!target) return
  const { message, stack } = describeError(error)
  if (isIgnoredError(message)) return
  const page = window.location.pathname.slice(0, 200)
  const key = `${message}|${page}`
  if (sent.has(key) || sent.size >= MAX_PER_PAGE_LOAD) return
  sent.add(key)
  try {
    await addDoc(collection(target.db, 'teams', target.teamId, 'errors'), {
      message,
      stack,
      source,
      page,
      who: target.who.slice(0, 120),
      at: new Date().toISOString(),
      agent: (navigator.userAgent || '').slice(0, 200),
    })
  } catch {
    // Reporting must never cause a problem of its own.
  }
}
