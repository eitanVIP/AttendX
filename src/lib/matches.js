// The Competition tab: matches (who played whom, the result, the battery, how
// we did) and the pre-match checklists the pit crew goes through. This file is
// only the rules - the page is pages/Competition.jsx.
//
// A match lives at teams/{teamId}/matches: { label, event, date, time,
// ourAlliance ('red' | 'blue'), red: [3 team numbers], blue: [3], battery,
// result: { red, blue } (the alliance scores - they come from The Blue Alliance,
// see lib/tba.js, and can be typed too), performance: { rating 0-5, notes,
// points } (how we did and how many points our robot scored: typed by us),
// checks: { mechanical: [item ids ticked], electrical: [...],
// software: [...] }, approval: null | { at, by, warnings } }.
//
// The checklists themselves (which items there are) are one shared list per
// team at settings/matchChecklists, edited on the Competition tab; until a team
// edits them the built-in lists below are used.

import { t } from './i18n'

export const MATCH_SECTIONS = ['mechanical', 'electrical', 'software']

// Shown with t() so they read in Hebrew too; an item a team adds itself is
// shown as typed.
export const SECTION_LABELS = { mechanical: 'Mechanical', electrical: 'Electrical', software: 'Software' }

const item = (id, text) => ({ id, text })

export const DEFAULT_MATCH_CHECKLISTS = {
  mechanical: [
    item('mech-bumpers', 'Bumpers are on, secured and the right alliance colour'),
    item('mech-fasteners', 'Frame, bolts and fasteners are tight - nothing loose'),
    item('mech-mechanisms', 'Every mechanism moves freely through its full range'),
    item('mech-drivetrain', 'Chains, belts and gears: tension and lubrication checked'),
    item('mech-wheels', 'Wheels or treads are in good shape and tight'),
    item('mech-pneumatics', 'Pneumatics: pressure is set and there are no leaks'),
    item('mech-intake', 'The intake and game piece holder are clear and secure'),
    item('mech-limits', 'The robot is within the weight and size limits'),
    item('mech-clean', 'Nothing is sticking out and there is no debris on the robot'),
  ],
  electrical: [
    item('elec-charged', 'The battery is fully charged (voltage checked)'),
    item('elec-secured', 'The battery is strapped in and its connectors are tight'),
    item('elec-breaker', 'The main breaker works and is easy to reach'),
    item('elec-radio', 'The radio is powered and its wires are tight'),
    item('elec-lights', 'The roboRIO and power distribution lights look normal'),
    item('elec-breakers', 'All breakers and fuses are in the right slots'),
    item('elec-wires', 'Wires are tidy, secured and not pinched'),
    item('elec-can', 'Motor controllers and CAN devices show the right lights'),
  ],
  software: [
    item('soft-deployed', 'The latest code is deployed to the robot'),
    item('soft-auto', 'The right autonomous routine is selected'),
    item('soft-ds', 'The Driver Station is connected: communications and code lights are green'),
    item('soft-controllers', 'Joysticks and controllers are mapped correctly'),
    item('soft-zeroed', 'Sensors are zeroed (gyro, encoders, arm)'),
    item('soft-alliance', 'Alliance colour and starting position are set'),
    item('soft-vision', 'The vision camera is on and the right pipeline is selected'),
    item('soft-logging', 'Log recording is on'),
  ],
}

// A team's saved lists, with the built-in list standing in for any section it
// has not set.
export function checklistTemplates(saved) {
  return Object.fromEntries(
    MATCH_SECTIONS.map((section) => [section, Array.isArray(saved?.[section]) ? saved[section] : DEFAULT_MATCH_CHECKLISTS[section]])
  )
}

const pad = (list) => [0, 1, 2].map((i) => String(list?.[i] ?? ''))

export function emptyMatch(ourTeam = '', date = '') {
  return {
    label: '',
    event: '',
    date,
    time: '',
    ourAlliance: 'red',
    red: [String(ourTeam), '', ''],
    blue: ['', '', ''],
    battery: '',
    result: { red: '', blue: '' },
    performance: { rating: 0, notes: '', points: '' },
    checks: { mechanical: [], electrical: [], software: [] },
    approval: null,
  }
}

// A stored match with every field present, so the page never meets a missing one.
export function normalizeMatch(match) {
  const base = emptyMatch()
  return {
    ...base,
    ...match,
    red: pad(match?.red),
    blue: pad(match?.blue),
    result: { ...base.result, ...match?.result },
    performance: { ...base.performance, ...match?.performance },
    checks: { ...base.checks, ...match?.checks },
    approval: match?.approval || null,
  }
}

export const teamsOf = (list) => (list || []).map((n) => String(n).trim()).filter(Boolean)

// Choosing our alliance moves our own team number across, so it is never in
// both lists and never missing from the side we are on.
export function switchAlliance(match, color, ourTeam) {
  if (color === match.ourAlliance) return match
  const other = color === 'red' ? 'blue' : 'red'
  const without = (list) => pad(list).map((n) => (n === String(ourTeam) ? '' : n))
  const target = without(match[color])
  if (!target.includes(String(ourTeam))) {
    const free = target.indexOf('')
    if (free !== -1) target[free] = String(ourTeam)
  }
  return { ...match, ourAlliance: color, [color]: target, [other]: without(match[other]) }
}

const isScore = (value) => value !== '' && value !== null && value !== undefined && Number.isFinite(Number(value))

// Both scores are in: the match has been played.
export const matchPlayed = (match) => isScore(match?.result?.red) && isScore(match?.result?.blue)

// Our score and theirs, from the alliance we were on (null until played).
export function ourScores(match) {
  if (!matchPlayed(match)) return null
  const red = Number(match.result.red)
  const blue = Number(match.result.blue)
  return match.ourAlliance === 'blue' ? { us: blue, them: red } : { us: red, them: blue }
}

// The points our robot scored cannot be more than our whole alliance scored.
// Returns our alliance's score when the typed points are higher than it, else
// null (also while there is no score to compare with yet).
export function pointsAboveAlliance(match) {
  const scores = ourScores(match)
  const points = match?.performance?.points
  if (!scores || !isScore(points)) return null
  return Number(points) > scores.us ? scores.us : null
}

// 'win' | 'loss' | 'tie', or null before the match has a result.
export function matchOutcome(match) {
  const scores = ourScores(match)
  if (!scores) return null
  if (scores.us > scores.them) return 'win'
  if (scores.us < scores.them) return 'loss'
  return 'tie'
}

// The checklist of one section against what has been ticked. A tick for an item
// that was since removed from the list does not count.
export function sectionReport(items, checkedIds) {
  const checked = new Set(checkedIds || [])
  const missing = (items || []).filter((it) => !checked.has(it.id))
  return { total: (items || []).length, done: (items || []).length - missing.length, missing }
}

// All three sections at once: how far along they are and what is not ticked.
export function checklistReport(templates, checks) {
  const sections = MATCH_SECTIONS.map((section) => ({ section, ...sectionReport(templates?.[section], checks?.[section]) }))
  const total = sections.reduce((n, s) => n + s.total, 0)
  const done = sections.reduce((n, s) => n + s.done, 0)
  return { sections, total, done, missingCount: total - done, complete: total === done }
}

// What gets saved when someone presses OK on the checklists: when, by whom and
// - the point of it - every item that was not ticked, by its text, so the match
// keeps saying "approved with a warning" even if the lists are edited later.
export function buildApproval(templates, checks, by, now = new Date()) {
  const warnings = checklistReport(templates, checks)
    .sections.filter((s) => s.missing.length > 0)
    .map((s) => ({ section: s.section, missing: s.missing.map((m) => m.text) }))
  return { at: now.toISOString(), by: by || '', warnings }
}

export const approvalWarningCount = (approval) => (approval?.warnings || []).reduce((n, w) => n + w.missing.length, 0)

// Where the checklists stand, for the badge: 'approved' | 'approved-warnings' |
// 'ready' (everything ticked, not yet approved) | 'incomplete' | 'not-started'.
export function checklistState(templates, match) {
  if (match?.approval) return approvalWarningCount(match.approval) > 0 ? 'approved-warnings' : 'approved'
  const report = checklistReport(templates, match?.checks)
  if (report.complete) return 'ready'
  return report.done === 0 ? 'not-started' : 'incomplete'
}

// Upcoming matches soonest first, played ones latest first.
export function splitMatches(matches) {
  const key = (m) => `${m.date || ''} ${m.time || ''}`
  const upcoming = matches.filter((m) => !matchPlayed(m)).sort((a, b) => key(a).localeCompare(key(b)))
  const played = matches.filter(matchPlayed).sort((a, b) => key(b).localeCompare(key(a)))
  return { upcoming, played }
}

// Names of the batteries used so far (for the suggestions in the battery box).
export function usedBatteries(matches) {
  return [...new Set(matches.map((m) => String(m.battery || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
}

// The events the matches are from, the most recent one first, with how many
// matches each has. Matches without an event are left out (they only show under
// "all events").
export function matchEvents(matches) {
  const events = new Map()
  for (const m of matches) {
    const name = String(m.event || '').trim()
    if (!name) continue
    const last = orderKey(m)
    const cur = events.get(name) || { event: name, count: 0, last: '' }
    events.set(name, { event: name, count: cur.count + 1, last: last > cur.last ? last : cur.last })
  }
  return [...events.values()].sort((a, b) => b.last.localeCompare(a.last)).map(({ event, count }) => ({ event, count }))
}

// The matches of one event; an empty event means all of them.
export function matchesAtEvent(matches, event) {
  if (!event) return matches
  return matches.filter((m) => String(m.event || '').trim() === event)
}

// What a match with no year at all is filed under.
export const OTHER_SEASON = 'other'

// The season a match belongs to: the year in its Blue Alliance key
// ("2025isde2_qm1"), else the year of its date.
export function matchYear(m) {
  const fromKey = /^(\d{4})/.exec(String(m.tbaKey || ''))
  const year = fromKey ? fromKey[1] : String(m.date || '').slice(0, 4)
  return /^\d{4}$/.test(year) ? year : OTHER_SEASON
}

// The events grouped by season, the latest season first (matches with no year
// last), each with its events as matchEvents lists them:
// [{ year, count, events: [{ event, count }] }]. Two seasons never share an
// event, even when the events have the same name.
export function matchSeasons(matches) {
  const seasons = new Map()
  for (const m of matches) {
    const year = matchYear(m)
    seasons.set(year, [...(seasons.get(year) || []), m])
  }
  const rank = (year) => (year === OTHER_SEASON ? '' : year)
  return [...seasons.entries()]
    .sort(([a], [b]) => rank(b).localeCompare(rank(a)))
    .map(([year, list]) => ({ year, count: list.length, events: matchEvents(list) }))
}

// The matches of one season, or of one event in it; an empty year means all of them.
export function matchesInSeason(matches, year, event = '') {
  return matchesAtEvent(year ? matches.filter((m) => matchYear(m) === year) : matches, event)
}

// "Mechanical: Bumpers; Bolts" - one line per section for a warning. Takes the
// sections of a report (missing items as { text }) or an approval's warnings
// (missing items as plain text).
export function warningLines(sections) {
  return sections.map((s) => `${t(SECTION_LABELS[s.section])}: ${s.missing.map((m) => t(typeof m === 'string' ? m : m.text)).join('; ')}`)
}

// ---- the season at a glance, batteries, faster entry, export ----------------

// Record, average score and average rating over the matches that were played.
export function seasonSummary(matches) {
  const played = matches.filter(matchPlayed)
  let wins = 0
  let losses = 0
  let ties = 0
  let scoreSum = 0
  let ratingSum = 0
  let rated = 0
  let pointsSum = 0
  let withPoints = 0
  for (const m of played) {
    const outcome = matchOutcome(m)
    if (outcome === 'win') wins += 1
    else if (outcome === 'loss') losses += 1
    else ties += 1
    scoreSum += ourScores(m).us
    const rating = Number(m.performance?.rating) || 0
    if (rating > 0) {
      ratingSum += rating
      rated += 1
    }
    if (isScore(m.performance?.points)) {
      pointsSum += Number(m.performance.points)
      withPoints += 1
    }
  }
  return {
    played: played.length,
    wins,
    losses,
    ties,
    avgScore: played.length ? scoreSum / played.length : null,
    avgRating: rated ? ratingSum / rated : null,
    avgPoints: withPoints ? pointsSum / withPoints : null,
  }
}

// How each battery has done: matches it was in, our record with it, last use.
export function batteryStats(matches) {
  const byBattery = new Map()
  for (const m of matches) {
    const battery = String(m.battery || '').trim()
    if (!battery) continue
    const row = byBattery.get(battery) || { battery, matches: 0, wins: 0, losses: 0, ties: 0, last: '' }
    row.matches += 1
    const outcome = matchOutcome(m)
    if (outcome === 'win') row.wins += 1
    else if (outcome === 'loss') row.losses += 1
    else if (outcome === 'tie') row.ties += 1
    if ((m.date || '') > row.last) row.last = m.date || ''
    byBattery.set(battery, row)
  }
  return [...byBattery.values()].sort((a, b) => a.battery.localeCompare(b.battery, undefined, { numeric: true }))
}

const orderKey = (m) => `${m.date || ''} ${m.time || '00:00'} ${m.createdAt || '~'}`

// The match played just before `match` (an unsaved one counts as the latest).
export function previousMatch(matches, match) {
  const mine = orderKey(match)
  return matches.filter((m) => m.id !== match.id && orderKey(m) < mine).sort((a, b) => orderKey(b).localeCompare(orderKey(a)))[0] || null
}

// "Qualification 12" -> "Qualification 13"; '' when the name has no number to count on.
export function suggestLabel(label) {
  const found = /^(.*?)(\d+)\s*$/.exec(String(label || ''))
  return found ? `${found[1]}${Number(found[2]) + 1}` : ''
}

// A new match starts from the last one: same event, the next number, and today's
// date (or the last match's date if that is still to come).
export function newMatchDefaults(matches, ourTeam, today) {
  const base = emptyMatch(ourTeam, today)
  const latest = [...matches].sort((a, b) => orderKey(b).localeCompare(orderKey(a)))[0]
  if (!latest) return base
  return { ...base, label: suggestLabel(latest.label), event: latest.event || '', date: latest.date && latest.date >= today ? latest.date : today }
}

// The matches as rows for a CSV file, oldest first. `Not checked` is what was
// open when the checklists were approved, or what is open now.
export function matchCsv(matches, templates) {
  const headers = ['Match', 'Date', 'Time', 'Event', 'Our alliance', 'Red teams', 'Blue teams', 'Red score', 'Blue score', 'Result', 'Battery', 'Rating', 'Our points', 'Notes', 'Checklists', 'Not checked']
  const rows = [...matches]
    .sort((a, b) => orderKey(a).localeCompare(orderKey(b)))
    .map((m) => {
      const open = m.approval
        ? m.approval.warnings
        : checklistReport(templates, m.checks).sections.filter((s) => s.missing.length > 0).map((s) => ({ section: s.section, missing: s.missing.map((i) => i.text) }))
      return [
        m.label,
        m.date,
        m.time,
        m.event,
        m.ourAlliance,
        teamsOf(m.red).join(' '),
        teamsOf(m.blue).join(' '),
        matchPlayed(m) ? m.result.red : '',
        matchPlayed(m) ? m.result.blue : '',
        matchOutcome(m) || '',
        m.battery,
        m.performance?.rating || '',
        isScore(m.performance?.points) ? m.performance.points : '',
        m.performance?.notes || '',
        checklistState(templates, m),
        open.map((w) => `${SECTION_LABELS[w.section]}: ${w.missing.join('; ')}`).join(' | '),
      ]
    })
  return { headers, rows }
}
