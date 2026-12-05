import { describe, expect, it } from 'vitest'
import he from '../locales/he'
import {
  DEFAULT_MATCH_CHECKLISTS,
  MATCH_SECTIONS,
  SECTION_LABELS,
  buildApproval,
  checklistReport,
  checklistState,
  checklistTemplates,
  emptyMatch,
  matchOutcome,
  matchCsv,
  matchPlayed,
  newMatchDefaults,
  matchEvents,
  matchesAtEvent,
  matchesInSeason,
  matchSeasons,
  matchYear,
  normalizeMatch,
  ourScores,
  pointsAboveAlliance,
  previousMatch,
  sectionReport,
  seasonSummary,
  splitMatches,
  suggestLabel,
  switchAlliance,
  usedBatteries,
  batteryStats,
} from './matches'

const templates = {
  mechanical: [{ id: 'm1', text: 'Bumpers' }, { id: 'm2', text: 'Bolts' }],
  electrical: [{ id: 'e1', text: 'Battery' }],
  software: [{ id: 's1', text: 'Code' }, { id: 's2', text: 'Auto' }],
}

describe('built-in checklists', () => {
  it('have items for every section, with unique ids', () => {
    const ids = MATCH_SECTIONS.flatMap((s) => DEFAULT_MATCH_CHECKLISTS[s].map((i) => i.id))
    for (const s of MATCH_SECTIONS) expect(DEFAULT_MATCH_CHECKLISTS[s].length).toBeGreaterThan(4)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('all read in Hebrew too', () => {
    const missing = [...Object.values(SECTION_LABELS), ...MATCH_SECTIONS.flatMap((s) => DEFAULT_MATCH_CHECKLISTS[s].map((i) => i.text))].filter((text) => !(text in he))
    expect(missing).toEqual([])
  })
})

describe('checklistTemplates', () => {
  it('uses the built-in list for a section the team has not set', () => {
    const merged = checklistTemplates({ software: [{ id: 'x', text: 'Mine' }] })
    expect(merged.software).toEqual([{ id: 'x', text: 'Mine' }])
    expect(merged.mechanical).toBe(DEFAULT_MATCH_CHECKLISTS.mechanical)
    expect(checklistTemplates(undefined).electrical).toBe(DEFAULT_MATCH_CHECKLISTS.electrical)
  })

  it('keeps a list the team emptied on purpose', () => {
    expect(checklistTemplates({ software: [] }).software).toEqual([])
  })
})

describe('checklist report', () => {
  it('counts what is ticked and lists what is not', () => {
    const report = sectionReport(templates.mechanical, ['m1'])
    expect(report.total).toBe(2)
    expect(report.done).toBe(1)
    expect(report.missing).toEqual([{ id: 'm2', text: 'Bolts' }])
  })

  it('ignores a tick for an item that was removed from the list', () => {
    expect(sectionReport(templates.mechanical, ['m1', 'gone']).done).toBe(1)
  })

  it('adds the three sections together', () => {
    const report = checklistReport(templates, { mechanical: ['m1', 'm2'], electrical: [], software: ['s1'] })
    expect(report.total).toBe(5)
    expect(report.done).toBe(3)
    expect(report.missingCount).toBe(2)
    expect(report.complete).toBe(false)
    expect(checklistReport(templates, { mechanical: ['m1', 'm2'], electrical: ['e1'], software: ['s1', 's2'] }).complete).toBe(true)
  })
})

describe('approval', () => {
  const now = new Date('2026-12-03T10:00:00Z')

  it('records every item that was not ticked, by its text', () => {
    const approval = buildApproval(templates, { mechanical: ['m1'], electrical: ['e1'], software: [] }, 'mentor', now)
    expect(approval.by).toBe('mentor')
    expect(approval.at).toBe('2026-12-03T10:00:00.000Z')
    expect(approval.warnings).toEqual([
      { section: 'mechanical', missing: ['Bolts'] },
      { section: 'software', missing: ['Code', 'Auto'] },
    ])
  })

  it('has no warnings when everything is ticked', () => {
    const all = { mechanical: ['m1', 'm2'], electrical: ['e1'], software: ['s1', 's2'] }
    expect(buildApproval(templates, all, 'x', now).warnings).toEqual([])
  })

  it('decides the state shown on the match', () => {
    const none = normalizeMatch({})
    expect(checklistState(templates, none)).toBe('not-started')
    expect(checklistState(templates, { ...none, checks: { ...none.checks, mechanical: ['m1'] } })).toBe('incomplete')
    const all = { mechanical: ['m1', 'm2'], electrical: ['e1'], software: ['s1', 's2'] }
    expect(checklistState(templates, { ...none, checks: all })).toBe('ready')
    expect(checklistState(templates, { ...none, checks: all, approval: buildApproval(templates, all, 'x', now) })).toBe('approved')
    expect(checklistState(templates, { ...none, approval: buildApproval(templates, none.checks, 'x', now) })).toBe('approved-warnings')
  })
})

describe('result', () => {
  const played = (red, blue, ourAlliance) => ({ ourAlliance, result: { red, blue } })

  it('is only there once both scores are in', () => {
    expect(matchPlayed({ result: { red: '', blue: '' } })).toBe(false)
    expect(matchPlayed({ result: { red: 10, blue: '' } })).toBe(false)
    expect(matchPlayed({ result: { red: 0, blue: 0 } })).toBe(true)
    expect(matchOutcome({ result: { red: '', blue: '' } })).toBeNull()
  })

  it('reads win, loss or tie from the alliance we were on', () => {
    expect(matchOutcome(played(120, 98, 'red'))).toBe('win')
    expect(matchOutcome(played(120, 98, 'blue'))).toBe('loss')
    expect(matchOutcome(played(50, 50, 'blue'))).toBe('tie')
    expect(ourScores(played('120', '98', 'blue'))).toEqual({ us: 98, them: 120 })
  })
})

describe('alliances', () => {
  it('moves our team to the other alliance', () => {
    const match = { ...emptyMatch('3211'), red: ['3211', '1690', ''], blue: ['254', '', ''] }
    const moved = switchAlliance(match, 'blue', '3211')
    expect(moved.ourAlliance).toBe('blue')
    expect(moved.red).toEqual(['', '1690', ''])
    expect(moved.blue).toEqual(['254', '3211', ''])
    expect(switchAlliance(moved, 'blue', '3211')).toBe(moved)
  })

  it('starts a new match with us on red', () => {
    expect(emptyMatch('3211', '2026-12-03').red).toEqual(['3211', '', ''])
  })
})

describe('lists', () => {
  it('splits upcoming (soonest first) from played (latest first)', () => {
    const a = { id: 'a', date: '2026-12-05', time: '10:00', result: { red: '', blue: '' } }
    const b = { id: 'b', date: '2026-12-04', time: '09:00', result: { red: '', blue: '' } }
    const c = { id: 'c', date: '2026-12-01', result: { red: 10, blue: 5 } }
    const d = { id: 'd', date: '2026-12-02', result: { red: 1, blue: 2 } }
    const { upcoming, played } = splitMatches([a, b, c, d])
    expect(upcoming.map((m) => m.id)).toEqual(['b', 'a'])
    expect(played.map((m) => m.id)).toEqual(['d', 'c'])
  })

  it('suggests the batteries used before, once each', () => {
    expect(usedBatteries([{ battery: 'B2' }, { battery: 'B10' }, { battery: ' B2 ' }, { battery: '' }, {}])).toEqual(['B2', 'B10'])
  })

  it('fills in a stored match that is missing fields', () => {
    const match = normalizeMatch({ label: 'Q1', red: ['1'] })
    expect(match.red).toEqual(['1', '', ''])
    expect(match.checks.software).toEqual([])
    expect(match.approval).toBeNull()
  })
})

describe('season summary', () => {
  const m = (red, blue, ourAlliance, rating = 0, battery = '', date = '2026-12-01') => ({ result: { red, blue }, ourAlliance, performance: { rating }, battery, date })

  it('adds up the record and the averages over played matches only', () => {
    const summary = seasonSummary([m(100, 80, 'red', 4), m(60, 90, 'red', 2), m(70, 70, 'blue', 0), m('', '', 'red', 5)])
    expect(summary).toMatchObject({ played: 3, wins: 1, losses: 1, ties: 1 })
    expect(summary.avgScore).toBeCloseTo((100 + 60 + 70) / 3)
    expect(summary.avgRating).toBe(3)
    expect(summary.avgPoints).toBeNull()
  })

  it('averages the points our robot scored over the matches where they were typed in', () => {
    const withPoints = (points) => ({ result: { red: 10, blue: 5 }, ourAlliance: 'red', performance: { points } })
    expect(seasonSummary([withPoints(30), withPoints(50), withPoints(''), withPoints(0)]).avgPoints).toBe(80 / 3)
  })

  it('has no averages before anything was played', () => {
    expect(seasonSummary([])).toMatchObject({ played: 0, avgScore: null, avgRating: null })
  })
})

describe('batteries', () => {
  it('counts the matches and our record for each battery, and the last use', () => {
    const rows = batteryStats([
      { battery: 'B10', date: '2026-12-01', ourAlliance: 'red', result: { red: 5, blue: 9 } },
      { battery: 'B2', date: '2026-12-01', ourAlliance: 'red', result: { red: 9, blue: 5 } },
      { battery: ' B2 ', date: '2026-12-03', ourAlliance: 'red', result: { red: 1, blue: 1 } },
      { battery: '', date: '2026-12-03', result: { red: '', blue: '' } },
    ])
    expect(rows.map((r) => r.battery)).toEqual(['B2', 'B10'])
    expect(rows[0]).toMatchObject({ matches: 2, wins: 1, ties: 1, losses: 0, last: '2026-12-03' })
    expect(rows[1]).toMatchObject({ matches: 1, losses: 1 })
  })

  it('finds the match played just before another', () => {
    const list = [
      { id: 'a', date: '2026-12-01', time: '09:00' },
      { id: 'b', date: '2026-12-01', time: '10:00' },
      { id: 'c', date: '2026-12-02', time: '', createdAt: '2026-12-02T08:00:00Z' },
    ]
    expect(previousMatch(list, list[1]).id).toBe('a')
    expect(previousMatch(list, list[0])).toBeNull()
    expect(previousMatch(list, { date: '2026-12-02' }).id).toBe('c')
  })
})

describe('starting a new match', () => {
  it('counts the number on from the last match', () => {
    expect(suggestLabel('Qualification 12')).toBe('Qualification 13')
    expect(suggestLabel('Q9')).toBe('Q10')
    expect(suggestLabel('Final')).toBe('')
    expect(suggestLabel('')).toBe('')
  })

  it('starts from the latest match: event, next number, and not a date in the past', () => {
    const list = [
      { id: 'a', label: 'Qualification 11', event: 'District', date: '2026-12-02' },
      { id: 'b', label: 'Qualification 12', event: 'District', date: '2026-12-03' },
    ]
    const next = newMatchDefaults(list, '3211', '2026-12-03')
    expect(next).toMatchObject({ label: 'Qualification 13', event: 'District', date: '2026-12-03' })
    expect(next.red[0]).toBe('3211')
    expect(newMatchDefaults(list, '3211', '2026-12-10').date).toBe('2026-12-10')
    expect(newMatchDefaults([], '3211', '2026-12-03').label).toBe('')
  })
})

describe('CSV', () => {
  it('has a row per match, oldest first, with what was not checked', () => {
    const none = normalizeMatch({ label: 'Q2', date: '2026-12-02', battery: 'B1', red: ['3211'], blue: ['254'], result: { red: 10, blue: 5 }, performance: { rating: 4, notes: 'ok', points: 18 } })
    const earlier = normalizeMatch({ label: 'Q1', date: '2026-12-01' })
    const { headers, rows } = matchCsv([none, earlier], templates)
    expect(headers).toHaveLength(rows[0].length)
    expect(rows.map((r) => r[0])).toEqual(['Q1', 'Q2'])
    expect(rows[1].slice(5, 15)).toEqual(['3211', '254', 10, 5, 'win', 'B1', 4, 18, 'ok', 'not-started'])
    expect(rows[1][15]).toContain('Mechanical: Bumpers; Bolts')
  })
})

describe('points our robot scored', () => {
  const match = (points, ourAlliance = 'red') => ({ ourAlliance, result: { red: 100, blue: 60 }, performance: { points } })

  it('is fine up to what our alliance scored, and equal is fine too', () => {
    expect(pointsAboveAlliance(match(40))).toBeNull()
    expect(pointsAboveAlliance(match(100))).toBeNull()
    expect(pointsAboveAlliance(match(0))).toBeNull()
  })

  it('is too high above it, and says what our alliance scored', () => {
    expect(pointsAboveAlliance(match(101))).toBe(100)
    expect(pointsAboveAlliance(match(80, 'blue'))).toBe(60)
  })

  it('cannot be checked before the match has a score, or while the points are empty', () => {
    expect(pointsAboveAlliance({ ourAlliance: 'red', result: { red: '', blue: '' }, performance: { points: 500 } })).toBeNull()
    expect(pointsAboveAlliance(match(''))).toBeNull()
    expect(pointsAboveAlliance({})).toBeNull()
  })
})

describe('events', () => {
  const m = (event, date) => ({ event, date, time: '' })
  const matches = [m('Off Season', '2026-12-06'), m('District 1', '2026-06-28'), m('District 1', '2026-06-29'), m('', '2026-07-01')]

  it('lists the events, the most recent first, with their match counts', () => {
    expect(matchEvents(matches)).toEqual([
      { event: 'Off Season', count: 1 },
      { event: 'District 1', count: 2 },
    ])
    expect(matchEvents([])).toEqual([])
  })

  it('picks the matches of one event, or all of them', () => {
    expect(matchesAtEvent(matches, 'District 1')).toHaveLength(2)
    expect(matchesAtEvent(matches, '')).toBe(matches)
    expect(matchesAtEvent(matches, 'Nowhere')).toEqual([])
  })
})

describe('seasons', () => {
  const m = (event, date, tbaKey) => ({ event, date, time: '', tbaKey })
  const matches = [
    m('Off Season', '2025-10-08', '2025isios_qm8'),
    m('District 1', '2025-02-26', '2025isde1_qm1'),
    m('District 1', '2026-06-28', '2026isde1_qm3'),
    m('District 1', '2026-06-29', '2026isde1_qm7'),
    m('Practice', '2026-01-10'),
    m('Mystery', ''),
  ]

  it('takes the season from the Blue Alliance key, else from the date, else files it as other', () => {
    expect(matchYear(matches[0])).toBe('2025')
    expect(matchYear(matches[4])).toBe('2026')
    expect(matchYear(matches[5])).toBe('other')
  })

  it('groups the events by season, latest first, never mixing a same-named event of two years', () => {
    expect(matchSeasons(matches)).toEqual([
      { year: '2026', count: 3, events: [{ event: 'District 1', count: 2 }, { event: 'Practice', count: 1 }] },
      { year: '2025', count: 2, events: [{ event: 'Off Season', count: 1 }, { event: 'District 1', count: 1 }] },
      { year: 'other', count: 1, events: [{ event: 'Mystery', count: 1 }] },
    ])
  })

  it('picks a whole season, one event of a season, or everything', () => {
    expect(matchesInSeason(matches, '2025')).toHaveLength(2)
    expect(matchesInSeason(matches, '2026', 'District 1')).toHaveLength(2)
    expect(matchesInSeason(matches, '2025', 'District 1')).toHaveLength(1)
    expect(matchesInSeason(matches, '')).toBe(matches)
  })
})
