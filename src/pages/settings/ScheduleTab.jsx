import EventsSection from './EventsSection'
import CommunityHoursSection from './CommunityHoursSection'

// Settings' Schedule tab: events and community hours.
// Loaded the first time the tab is opened (see Settings.jsx).
export default function ScheduleTab({ team }) {
  return (
    <>
      <EventsSection teamId={team?.id} />
      <CommunityHoursSection teamId={team?.id} />
    </>
  )
}
