import { useEffect, useState } from 'react'
import { dateLocale, t } from '../lib/i18n'
import { syncAge } from '../lib/syncAge'

// "Updated from Todoist 5 minutes ago", and a warning once the sync has been
// quiet for over an hour (the computer it runs on is probably off). Shows
// nothing for a team that has never used the sync.
export default function SyncNote({ at }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])
  const age = syncAge(at, now)
  if (!age) return null
  const when = new Intl.RelativeTimeFormat(dateLocale(), { numeric: 'auto' }).format(-age.value, age.unit)
  return (
    <p className={age.stale ? '' : 'muted'} style={{ fontSize: 13, margin: '0 0 10px', color: age.stale ? 'var(--warn-text)' : undefined }}>
      {age.stale ? t('⚠ This may be out of date - last updated from Todoist {when}', { when }) : t('Updated from Todoist {when}', { when })}
    </p>
  )
}
