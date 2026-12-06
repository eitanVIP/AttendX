import { useEffect, useState } from 'react'
import Tx from '../../components/Tx'
import { useEvents, useTrainings } from '../../lib/firestore-hooks'
import { syncAllDatesToCalendar } from '../../lib/actions'
import { connectGoogleCalendar, disconnectGoogleCalendar, getGoogleCalendarState, getRememberedGoogleAccount, isGoogleCalendarConfigured, isGoogleCalendarConnected, subscribeGoogleCalendar } from '../../lib/googleCalendar'
import { t } from '../../lib/i18n'

// Client-side only (see googleCalendar.js) - connecting signs into
// whichever Google account should own the events (the team's own shared
// account, not each admin's personal one) and keeps the token in memory
// for this tab only, never persisted. That means it has to be reconnected
// once a session (or once it expires, roughly an hour) before automatic
// sync on create/edit reaches Google again - "Add every existing date" is
// the reliable catch-up for whatever was created while nobody was
// connected, run it any time after reconnecting to be sure everything's
// caught up.
export default function GoogleCalendarSection({ teamId }) {
  const [calendarState, setCalendarState] = useState(getGoogleCalendarState())
  const [connecting, setConnecting] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState('')
  const [syncedMessage, setSyncedMessage] = useState('')
  const { data: events } = useEvents(teamId)
  const { data: allTrainings } = useTrainings(teamId)

  useEffect(() => subscribeGoogleCalendar(setCalendarState), [])

  const configured = isGoogleCalendarConfigured()
  const connected = isGoogleCalendarConnected()
  // Connected before this page load (or before the token's hour ran out) but
  // no token right now - not the same as never connected: the next click
  // renews it on its own (see ensureGoogleCalendarToken).
  const remembered = !connected ? getRememberedGoogleAccount() : null

  async function handleConnect() {
    setError('')
    setConnecting(true)
    try {
      await connectGoogleCalendar()
    } catch (e) {
      setError(e.message)
    }
    setConnecting(false)
  }

  async function handleSyncAll() {
    setError('')
    setSyncedMessage('')
    setSyncing(true)
    const trainings = allTrainings.filter((tx) => !tx.parentTrainingId)
    try {
      const { synced, failed } = await syncAllDatesToCalendar(teamId, { events, trainings })
      setSyncedMessage(
        `Added/updated ${synced} date${synced === 1 ? '' : 's'} on the calendar.` +
          (failed ? ` ${failed} failed - click again to retry just those (the rest won't be duplicated).` : '')
      )
    } catch (e) {
      setError(e.message)
    }
    setSyncing(false)
  }

  return (
    <div className="settings-section">
      <h2>{t('Google Calendar')}</h2>
      <p className="muted" style={{ marginBottom: 12 }}>
        {t('Events, training due dates and certification dates get an all-day entry on the connected Google calendar, and are removed when deleted. Use the team\'s shared Google account.')}
      </p>
      {!configured ? (
        <p className="card form-card" style={{ maxWidth: 520, fontSize: 13 }}>
        <Tx text="No Google Calendar client ID is set up ({id}). Create an OAuth 2.0 Web client for this project in Google Cloud Console (Calendar API enabled, this site's URL as an authorized origin), put its ID in {file} and rebuild." parts={{ id: <code>VITE_GOOGLE_CLIENT_ID</code>, file: <code>.env.local</code> }} />
      </p>
      ) : (
        <div className="card form-card" style={{ maxWidth: 520 }}>
          <p style={{ margin: 0 }}>
            {connected ? (
              <>
                {t('Connected')}{calendarState.email ? t(' as {email}', { email: calendarState.email }) : ''}.{' '}
                <span className="muted">
                  {t('The token renews itself on your next click.')}
                </span>
              </>
            ) : remembered ? (
              <>
                {calendarState.reconnecting ? t('Reconnecting…') : t('Waiting to reconnect.')}{' '}
                <span className="muted">
                  {remembered.email ? t('{email} was connected. ', { email: remembered.email }) : ''}
                  {t('Syncing resumes on your next click; if not, use Connect below.')}
                </span>
              </>
            ) : (
              <span className="muted">{t('Not connected - nothing syncs to a calendar right now.')}</span>
            )}
          </p>
          {error && <p className="form-error">{error}</p>}
          {syncedMessage && <p className="muted">{syncedMessage}</p>}
          <div className="form-actions" style={{ justifyContent: 'flex-start', marginTop: 10 }}>
            {connected ? (
              <button type="button" className="secondary" onClick={disconnectGoogleCalendar}>
                {t('Disconnect')}
              </button>
            ) : (
              <button type="button" onClick={handleConnect} disabled={connecting}>
                {connecting ? t('Connecting…') : t('Connect Google Calendar')}
              </button>
            )}
            <button type="button" className="secondary" onClick={handleSyncAll} disabled={!connected || syncing}>
              {syncing ? t('Adding…') : t('Add every existing date')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
