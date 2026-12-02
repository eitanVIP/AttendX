import { useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import { db } from '../firebase'
import { reportError, setErrorTarget } from '../lib/errorReport'

// Renders nothing. Tells the error reporter (lib/errorReport.js) which team to
// report to once an admin is signed in, and catches the errors the screens
// themselves do not (a failed background task, a rejected promise).
//
// Only admin pages report for now: a student's page may not write to the team's
// data, and letting it takes a Firestore rules change (see the
// `student-error-reports` branch).
export default function ErrorReporter() {
  const { team, user } = useAuth()
  const adminTeamId = team?.id
  const adminEmail = user?.email

  useEffect(() => {
    if (adminTeamId) setErrorTarget({ db, teamId: adminTeamId, who: `admin ${adminEmail || ''}`.trim() })
    else setErrorTarget(null)
  }, [adminTeamId, adminEmail])

  useEffect(() => {
    const onError = (event) => reportError(event.error || event.message, 'window')
    const onRejection = (event) => reportError(event.reason, 'promise')
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    return () => {
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
    }
  }, [])

  return null
}
