import AccountSection from './AccountSection'
import GoogleCalendarSection from './GoogleCalendarSection'
import ReportedProblemsSection from './ReportedProblemsSection'
import RecentlyDeletedSection from './RecentlyDeletedSection'
import BackupSection from './BackupSection'
import OfflineExportSection from './OfflineExportSection'

// Settings' Account & data tab.
// Loaded the first time the tab is opened (see Settings.jsx).
export default function AccountTab({ team }) {
  return (
    <>
      <AccountSection />
      <GoogleCalendarSection teamId={team?.id} />
      <ReportedProblemsSection teamId={team?.id} />
      <RecentlyDeletedSection teamId={team?.id} />
      <BackupSection teamId={team?.id} />
      <OfflineExportSection />
    </>
  )
}
