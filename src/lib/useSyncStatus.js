import { useEffect, useState, useSyncExternalStore } from 'react'
import { clearFailedWrites, getWriteState, subscribeWrites } from './offlineWrites'

// What the person at the stadium needs to know: is there a connection, is
// something still waiting to be uploaded, did something get turned down, and is
// the app saved on this device so it opens with no signal.
export default function useSyncStatus() {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false)
  const [saved, setSaved] = useState(false)
  const writes = useSyncExternalStore(subscribeWrites, getWriteState)

  useEffect(() => {
    const goOnline = () => setOnline(true)
    const goOffline = () => setOnline(false)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])

  // The service worker (saves the app itself, see scripts/sw.template.js) is
  // there once `ready` resolves; it never does in `npm run dev`.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    let alive = true
    navigator.serviceWorker.ready.then(() => alive && setSaved(true)).catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  return { online, saved, pending: writes.pending > 0, failed: writes.failed > 0, clearFailed: clearFailedWrites }
}
