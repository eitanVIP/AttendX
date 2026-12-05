// Taking the match setup from The Blue Alliance (thebluealliance.com) instead of
// typing it: our team's schedule at an event - which teams are on which
// alliance, when, and the alliance scores once a match is played. What is ours
// to write (how we did, the points our robot scored, the battery, the
// checklists) is never touched by it.
//
// It talks to TBA's public API (v3) straight from the browser, with a free read
// key from the team's TBA account page, saved once for the team's admins (see
// useTbaKey - in a place students cannot read). The rest of this file is plain
// mapping, so it is tested without the network.

import { t } from './i18n'

const BASE = 'https://www.thebluealliance.com/api/v3'

// An error with a `code` the page turns into a sentence: 'key' (not accepted),
// 'notfound', 'noevent' (no event to take matches from), 'network' (could not
// reach TBA) or 'http'.
function tbaError(code, message) {
  return Object.assign(new Error(message), { code })
}

export async function tbaGet(path, key) {
  let response
  try {
    response = await fetch(`${BASE}${path}`, { headers: { 'X-TBA-Auth-Key': key } })
  } catch {
    throw tbaError('network', 'Could not reach The Blue Alliance')
  }
  if (response.status === 401) throw tbaError('key', 'The key was not accepted')
  if (response.status === 404) throw tbaError('notfound', 'Not found')
  if (!response.ok) throw tbaError('http', `The Blue Alliance answered ${response.status}`)
  return response.json()
}

// "frc254" -> "254"
const teamNumber = (key) => String(key).replace(/^frc/, '')

const COMP_LEVELS = { qm: 'Qualification', ef: 'Eighth-final', qf: 'Quarterfinal', sf: 'Playoff', f: 'Final' }

// How a TBA match is named here. Qualification and final matches by number; the
// elimination rounds by their set (since 2023 each playoff match is its own set).
export function tbaMatchLabel(m) {
  const name = COMP_LEVELS[m.comp_level] || m.comp_level
  if (m.comp_level === 'qm') return `${name} ${m.match_number}`
  if (m.comp_level === 'f') return `${name} ${m.match_number}`
  if (m.comp_level === 'sf' && m.match_number === 1) return `${name} ${m.set_number}`
  return `${name} ${m.set_number} match ${m.match_number}`
}

const pad2 = (n) => String(n).padStart(2, '0')

// The scheduled (else predicted, else actual) start as local date and time.
export function tbaWhen(m) {
  const seconds = m.time || m.predicted_time || m.actual_time
  if (!seconds) return { date: '', time: '' }
  const d = new Date(seconds * 1000)
  return { date: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`, time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}` }
}

// A TBA match as one of ours. Only what TBA knows: our own checks, battery,
// approval and notes are never touched by an import.
export function tbaMatchToMatch(m, ourTeam, eventName = '') {
  const red = m.alliances?.red?.team_keys || []
  const blue = m.alliances?.blue?.team_keys || []
  const ourAlliance = blue.includes(`frc${ourTeam}`) ? 'blue' : 'red'
  const redScore = m.alliances?.red?.score
  const blueScore = m.alliances?.blue?.score
  const played = Number.isFinite(redScore) && Number.isFinite(blueScore) && redScore >= 0 && blueScore >= 0
  return {
    tbaKey: m.key,
    label: tbaMatchLabel(m),
    event: eventName || m.event_key || '',
    ...tbaWhen(m),
    ourAlliance,
    red: [0, 1, 2].map((i) => (red[i] ? teamNumber(red[i]) : '')),
    blue: [0, 1, 2].map((i) => (blue[i] ? teamNumber(blue[i]) : '')),
    result: played ? { red: redScore, blue: blueScore } : null,
  }
}

const sameList = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// What an import would do with each match: 'new', 'update' (TBA changed the
// time, the teams or the score) or 'same'. `changes` is what would be written.
export function planTbaImport(existing, imported) {
  const byKey = new Map(existing.filter((m) => m.tbaKey).map((m) => [m.tbaKey, m]))
  return imported.map((incoming) => {
    const current = byKey.get(incoming.tbaKey)
    if (!current) return { match: incoming, status: 'new', changes: incoming, id: null }
    const changes = {}
    for (const field of ['label', 'event', 'date', 'time', 'ourAlliance']) {
      // A blank from TBA (no time yet) never wipes what we have.
      if (incoming[field] && incoming[field] !== current[field]) changes[field] = incoming[field]
    }
    for (const field of ['red', 'blue']) {
      if (incoming[field].some(Boolean) && !sameList(incoming[field], current[field])) changes[field] = incoming[field]
    }
    if (incoming.result && (String(current.result?.red) !== String(incoming.result.red) || String(current.result?.blue) !== String(incoming.result.blue))) {
      changes.result = incoming.result
    }
    const changed = Object.keys(changes).length > 0
    return { match: incoming, status: changed ? 'update' : 'same', changes, id: current.id }
  })
}

// What went wrong, as a sentence the person can act on.
export function explainTbaError(error) {
  if (error.code === 'key') return t('The Blue Alliance did not accept the key.')
  if (error.code === 'notfound') return t('The Blue Alliance does not have that event or team.')
  if (error.code === 'noevent') return t('Your team has no event on The Blue Alliance this year yet.')
  if (error.code === 'network') return t('Could not reach The Blue Alliance - check the connection.')
  return t('The Blue Alliance had a problem - try again in a moment.')
}

// Which of the team's events to take the matches from, without being told: the
// one happening today (the day before and after count, for the pits), else the
// next one coming up, else the latest one that is over.
export function pickEvent(events, today) {
  const dated = (events || []).filter((e) => e.start_date && e.end_date)
  const dayBefore = (iso) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86400000).toISOString().slice(0, 10)
  const dayAfter = (iso) => new Date(Date.parse(`${iso}T00:00:00Z`) + 86400000).toISOString().slice(0, 10)
  const running = dated.filter((e) => dayBefore(e.start_date) <= today && today <= dayAfter(e.end_date))
  if (running.length > 0) return running.sort((a, b) => a.start_date.localeCompare(b.start_date))[0]
  const upcoming = dated.filter((e) => e.start_date > today).sort((a, b) => a.start_date.localeCompare(b.start_date))
  if (upcoming.length > 0) return upcoming[0]
  return [...dated].sort((a, b) => b.end_date.localeCompare(a.end_date))[0] || null
}

// Everything the page needs to import: the event (given, or picked from the
// team's events this year) and our matches there as ours, earliest first.
export async function loadTbaSchedule({ key, ourTeam, today, eventKey = '' }) {
  let event
  if (eventKey) {
    event = await tbaGet(`/event/${eventKey}/simple`, key)
  } else {
    const events = await tbaGet(`/team/frc${ourTeam}/events/${today.slice(0, 4)}/simple`, key)
    event = pickEvent(events, today)
    if (!event) throw tbaError('noevent', 'No event')
  }
  const list = await tbaGet(`/team/frc${ourTeam}/event/${event.key}/matches/simple`, key)
  const imported = [...list].sort((a, b) => (a.time || 0) - (b.time || 0)).map((m) => tbaMatchToMatch(m, ourTeam, event.name))
  return { event, imported }
}

// The whole season at once: our matches at every one of the given events (the
// team's events that year, as the panel found them), earliest first. Each
// match keeps the name of the event it was played at.
export async function loadTbaYear({ key, ourTeam, events }) {
  const perEvent = await Promise.all(
    events.map(async (event) => {
      const list = await tbaGet(`/team/frc${ourTeam}/event/${event.key}/matches/simple`, key)
      return list.map((m) => tbaMatchToMatch(m, ourTeam, event.name))
    })
  )
  return perEvent.flat().sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
}
