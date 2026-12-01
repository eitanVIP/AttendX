import { useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import StudentProfileView from '../components/StudentProfileView'
import { formatDate } from '../lib/calc'
import {
  useCommunityLogs,
  useCommunitySettings,
  useSessions,
  useStudentAttendance,
  useStudents,
  useTrainings,
} from '../lib/firestore-hooks'
import { deleteCommunityLog, updateStudentStreak } from '../lib/actions'
import { t } from '../lib/i18n'

// The admin's own view of one student - full access (can delete a
// mis-logged community-hours entry), fetched through the normal admin
// hooks. See StudentProfileView for everything this and the read-only
// student-facing MyProfile.jsx share.
export default function StudentProfile() {
  const { studentId } = useParams()
  const { team } = useAuth()
  const { data: students } = useStudents(team)
  const { data: trainings } = useTrainings(team?.id)
  const { data: sessions } = useSessions(team?.id)
  const { data: attendanceRecords, loading: attendanceLoading } = useStudentAttendance(team?.id, studentId)
  const { data: communityLogs } = useCommunityLogs(team?.id)
  const { settings: communitySettings } = useCommunitySettings(team?.id)

  const student = students.find((s) => s.id === studentId)

  async function handleDeleteLog(log) {
    if (!confirm(t('Delete this entry ({hours}h, {type}, {v3})?', { hours: log.hours, type: log.type, v3: formatDate(log.date) }))) return
    await deleteCommunityLog(team.id, log)
  }

  async function handleUpdateStreak(kind, changes) {
    await updateStudentStreak(team.id, student, kind, changes)
  }

  if (!student) return <div className="page-loading">{t('Loading student…')}</div>

  return (
    <StudentProfileView
      student={student}
      attendanceRecords={attendanceRecords}
      attendanceLoading={attendanceLoading}
      sessions={sessions}
      trainings={trainings}
      communityLogs={communityLogs}
      communitySettings={communitySettings}
      divisions={team?.divisions || []}
      subdivisionsByDivision={team?.subdivisionsByDivision || {}}
      streakResetDays={team?.streakResetDays}
      onDeleteLog={handleDeleteLog}
      onUpdateStreak={handleUpdateStreak}
      backLink={{ to: '/students', label: t('Students') }}
    />
  )
}
