// Saving with no signal. Firestore keeps a write on the device the moment it is
// made (the screen already shows it) and sends it as soon as there is a
// connection - but the promise it returns only settles once the SERVER has
// answered, so with no signal a "Saving..." would never finish. settleSoon
// waits for the server only for a moment: when there is no answer by then the
// change counts as saved on the device, and it keeps being tracked until it is
// uploaded. If the server turns it down later (for example a rule), that is
// remembered so the screen can say so instead of losing it silently.
//
// Pure (no Firebase import), so it can be tested without an API key.

let state = { pending: 0, failed: 0 }
const listeners = new Set()

function update(change) {
  state = { ...state, ...change(state) }
  for (const listener of listeners) listener()
}

export const getWriteState = () => state

export function subscribeWrites(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// The user has seen the "could not be uploaded" message.
export function clearFailedWrites() {
  update(() => ({ failed: 0 }))
}

const browserIsOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false

// Resolves when the write is accepted by the server, or - when that takes more
// than waitMs (a moment only when the browser knows it is offline) - once it is
// safely on the device. Rejects when the server says no within that time.
export function settleSoon(write, { waitMs = 2500, offlineMs = 60, isOffline = browserIsOffline } = {}) {
  update((s) => ({ pending: s.pending + 1 }))
  return new Promise((resolve, reject) => {
    let late = false
    const timer = setTimeout(
      () => {
        late = true
        resolve()
      },
      isOffline() ? offlineMs : waitMs
    )
    write.then(
      (value) => {
        clearTimeout(timer)
        update((s) => ({ pending: s.pending - 1 }))
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        update((s) => ({ pending: s.pending - 1, failed: late ? s.failed + 1 : s.failed }))
        if (!late) reject(error)
      }
    )
  })
}
