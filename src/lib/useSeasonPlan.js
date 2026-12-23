import { doc, onSnapshot } from 'firebase/firestore'
import { useEffect, useState } from 'react'

// One live document under the team's settings: undefined while loading, null
// when it doesn't exist (or can't be read).
function useSettingsDoc(database, teamId, name) {
  const [data, setData] = useState(undefined)
  useEffect(() => {
    if (!teamId) return
    return onSnapshot(
      doc(database, 'teams', teamId, 'settings', name),
      (snap) => setData(snap.exists() ? snap.data() : null),
      () => setData(null)
    )
  }, [database, teamId, name])
  return data
}

// The team calendar's events for the Gantt, copied in by
// scripts/todoist-sync.mjs. undefined while loading.
export function useSeasonPlan(database, teamId) {
  const data = useSettingsDoc(database, teamId, 'seasonPlan')
  return data === undefined ? undefined : data?.events || []
}

// When that script last ran (ISO), or '' if it never has.
export function useSyncedAt(database, teamId) {
  return useSettingsDoc(database, teamId, 'todoistSync')?.at || ''
}
