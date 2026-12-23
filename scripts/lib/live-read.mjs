// Keeps an up-to-date copy of a Firestore document or query. The first read()
// downloads it; after that Firestore sends only what changes, and an unchanged
// read() costs nothing - reading everything again each round would use up most
// of the free daily quota.
export function liveRead(ref, timeoutMs = 30000) {
  let current = null
  let listening = null
  let stop = () => {}

  function listen() {
    let failed = false
    const first = new Promise((resolve, reject) => {
      // Lost for good (or never answered): the next read() starts over.
      const fail = (err) => {
        clearTimeout(timer)
        failed = true
        listening = null
        stop()
        reject(err)
      }
      const timer = setTimeout(() => fail(new Error('Firestore did not answer')), timeoutMs)
      stop = ref.onSnapshot((snap) => {
        clearTimeout(timer)
        current = snap
        resolve()
      }, fail)
    })
    listening = failed ? null : first
    return first
  }

  return {
    async read() {
      await (listening || listen())
      return current
    },
    close() {
      stop()
      listening = null
    },
  }
}
