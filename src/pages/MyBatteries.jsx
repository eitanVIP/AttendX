import { useStudentAuth } from '../context/StudentAuthContext'
import BatteriesView from '../components/BatteriesView'
import { addStudentBattery, addStudentReading, useStudentBatteries } from '../lib/studentBatteries'

// The student side of the Batteries tab: students see every battery and can add
// a battery or a reading, but not change or delete anything (see BatteriesView's
// `canManage` and firestore.rules).
export default function MyBatteries() {
  const { verified, student } = useStudentAuth()
  const teamId = verified?.teamId
  const { batteries, readings, loading } = useStudentBatteries(teamId)
  const nothing = () => {}
  return (
    <BatteriesView
      batteries={batteries}
      readings={readings}
      loading={loading}
      canManage={false}
      onAddBattery={(battery) => addStudentBattery(teamId, battery, student?.fullName).catch(nothing)}
      onAddReading={(reading, label) => addStudentReading(teamId, reading, label, student?.fullName).catch(nothing)}
      onUpdateBattery={nothing}
      onDeleteBattery={nothing}
      onUpdateReading={nothing}
      onDeleteReading={nothing}
    />
  )
}
