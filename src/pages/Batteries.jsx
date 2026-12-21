import { useAuth } from '../context/AuthContext'
import BatteriesView from '../components/BatteriesView'
import { useBatteries, useBatteryReadings } from '../lib/firestore-hooks'
import {
  addBattery,
  addBatteryReading,
  deleteBattery,
  deleteBatteryReading,
  updateBattery,
  updateBatteryReading,
} from '../lib/actions'

// The admin side of the Batteries tab: everything, including editing, retiring
// and deleting. Students have their own copy (MyBatteries.jsx) that can only add.
export default function Batteries() {
  const { team } = useAuth()
  const { data: batteries, loading } = useBatteries(team?.id)
  const { data: readings } = useBatteryReadings(team?.id)
  return (
    <BatteriesView
      batteries={batteries}
      readings={readings}
      loading={loading}
      canManage
      onAddBattery={(battery) => addBattery(team.id, battery)}
      onUpdateBattery={(id, battery, summary) => updateBattery(team.id, id, battery, summary)}
      onDeleteBattery={(battery) => deleteBattery(team.id, battery)}
      onAddReading={(reading, label) => addBatteryReading(team.id, reading, label)}
      onUpdateReading={(id, reading, label) => updateBatteryReading(team.id, id, reading, label)}
      onDeleteReading={(id, label) => deleteBatteryReading(team.id, id, label)}
    />
  )
}
