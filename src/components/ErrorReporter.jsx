import { useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import { useStudentAuth } from '../context/StudentAuthContext'
import { communityDb, db } from '../firebase'
import { reportError, setErrorTarget } from '../lib/errorReport'

// Renders nothing. Tells the error reporter (lib/errorReport.js) which team to
// report to once an admin or a student is signed in, and catches the errors the
// screens themselves do not (a failed background task, a rejected promise).
export default function ErrorReporter() {
  const { team, user } = useAuth()
  const { verified, studentId } = useStudentAuth()

  const adminTeamId = team?.id
  const adminEmail = user?.email
  const studentTeamId = verified?.teamId

  useEffect(() => {
    if (adminTeamId) setErrorTarget({ db, teamId: adminTeamId, who: `admin ${adminEmail || ''}`.trim() })
    else if (studentTeamId) setErrorTarget({ db: communityDb, teamId: studentTeamId, who: `student ${studentId || ''}`.trim() })
    else setErrorTarget(null)
  }, [adminTeamId, adminEmail, studentTeamId, studentId])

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
