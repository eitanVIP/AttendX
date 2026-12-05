import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadTbaYear, pickEvent, planTbaImport, tbaMatchLabel, tbaMatchToMatch, tbaWhen } from './tba'

// Shaped like the "simple" matches The Blue Alliance returns (API v3).
const qual = (n, extra = {}) => ({
  key: `2026isde1_qm${n}`,
  comp_level: 'qm',
  set_number: 1,
  match_number: n,
  event_key: '2026isde1',
  time: 1795000000,
  alliances: {
    red: { score: -1, team_keys: ['frc3211', 'frc1690', 'frc1577'] },
    blue: { score: -1, team_keys: ['frc254', 'frc118', 'frc4414'] },
  },
  ...extra,
})

describe('tbaMatchLabel', () => {
  it('names qualification, playoff and final matches', () => {
    expect(tbaMatchLabel(qual(12))).toBe('Qualification 12')
    expect(tbaMatchLabel({ comp_level: 'sf', set_number: 7, match_number: 1 })).toBe('Playoff 7')
    expect(tbaMatchLabel({ comp_level: 'f', set_number: 1, match_number: 2 })).toBe('Final 2')
    expect(tbaMatchLabel({ comp_level: 'qf', set_number: 3, match_number: 2 })).toBe('Quarterfinal 3 match 2')
  })
})

describe('tbaWhen', () => {
  it('turns the scheduled time into a local date and time', () => {
    const when = tbaWhen({ time: 1795000000 })
    const d = new Date(1795000000 * 1000)
    expect(when.date).toBe(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
    expect(when.time).toMatch(/^\d{2}:\d{2}$/)
  })

  it('falls back to the predicted time and copes with no time at all', () => {
    expect(tbaWhen({ time: null, predicted_time: 1795000000 }).time).toMatch(/^\d{2}:\d{2}$/)
    expect(tbaWhen({})).toEqual({ date: '', time: '' })
  })
})

describe('tbaMatchToMatch', () => {
  it('maps the alliances, finds our side and leaves the result empty before the match', () => {
    const m = tbaMatchToMatch(qual(5), '3211', 'Israel District Event #1')
    expect(m).toMatchObject({ tbaKey: '2026isde1_qm5', label: 'Qualification 5', event: 'Israel District Event #1', ourAlliance: 'red' })
    expect(m.red).toEqual(['3211', '1690', '1577'])
    expect(m.blue).toEqual(['254', '118', '4414'])
    expect(m.result).toBeNull()
  })

  it('knows when we were on blue, and takes the scores once played', () => {
    const played = qual(6, { alliances: { red: { score: 90, team_keys: ['frc1', 'frc2', 'frc3'] }, blue: { score: 101, team_keys: ['frc3211', 'frc5', 'frc6'] } } })
    const m = tbaMatchToMatch(played, '3211')
    expect(m.ourAlliance).toBe('blue')
    expect(m.result).toEqual({ red: 90, blue: 101 })
    expect(m.event).toBe('2026isde1')
  })

  it('pads an alliance with fewer than three teams', () => {
    const m = tbaMatchToMatch(qual(1, { alliances: { red: { score: -1, team_keys: ['frc3211', 'frc2'] }, blue: { score: -1, team_keys: [] } } }), '3211')
    expect(m.red).toEqual(['3211', '2', ''])
    expect(m.blue).toEqual(['', '', ''])
  })
})

describe('planTbaImport', () => {
  const ours = (m, extra = {}) => ({ id: 'x1', ...tbaMatchToMatch(m, '3211'), result: { red: '', blue: '' }, ...extra })

  it('marks matches we do not have yet as new', () => {
    const plan = planTbaImport([], [tbaMatchToMatch(qual(1), '3211')])
    expect(plan[0]).toMatchObject({ status: 'new', id: null })
  })

  it('leaves a match that has not changed alone', () => {
    const incoming = tbaMatchToMatch(qual(2), '3211')
    expect(planTbaImport([ours(qual(2))], [incoming])[0].status).toBe('same')
  })

  it('updates a new time, new teams or a new score - and only those', () => {
    const existing = ours(qual(3))
    const later = tbaMatchToMatch(qual(3, { time: 1795003600, alliances: { red: { score: 70, team_keys: ['frc3211', 'frc9', 'frc1577'] }, blue: { score: 60, team_keys: ['frc254', 'frc118', 'frc4414'] } } }), '3211')
    const [row] = planTbaImport([existing], [later])
    expect(row.status).toBe('update')
    expect(row.id).toBe('x1')
    expect(Object.keys(row.changes)).toEqual(expect.arrayContaining(['red', 'result', 'time']))
    expect(row.changes.label).toBeUndefined()
    expect(row.changes.blue).toBeUndefined()
    expect(row.changes.result).toEqual({ red: 70, blue: 60 })
  })

  it('never wipes our result when TBA has no score yet', () => {
    const existing = ours(qual(4), { result: { red: 50, blue: 40 } })
    const [row] = planTbaImport([existing], [tbaMatchToMatch(qual(4), '3211')])
    expect(row.changes.result).toBeUndefined()
  })
})

describe('pickEvent', () => {
  const district = { key: '2026isde1', name: 'District 1', start_date: '2026-03-10', end_date: '2026-03-12' }
  const district2 = { key: '2026isde2', name: 'District 2', start_date: '2026-03-24', end_date: '2026-03-26' }
  const worlds = { key: '2026cmptx', name: 'Championship', start_date: '2026-04-29', end_date: '2026-05-02' }

  it('takes the event that is on today, and the day before or after counts', () => {
    expect(pickEvent([district, district2, worlds], '2026-03-11').key).toBe('2026isde1')
    expect(pickEvent([district, district2], '2026-03-09').key).toBe('2026isde1')
    expect(pickEvent([district, district2], '2026-03-13').key).toBe('2026isde1')
  })

  it('otherwise takes the next one coming up', () => {
    expect(pickEvent([district, district2, worlds], '2026-03-15').key).toBe('2026isde2')
    expect(pickEvent([district, district2, worlds], '2026-01-05').key).toBe('2026isde1')
  })

  it('otherwise the latest one that is over, and nothing when there are none', () => {
    expect(pickEvent([district, district2], '2026-06-01').key).toBe('2026isde2')
    expect(pickEvent([], '2026-06-01')).toBeNull()
    expect(pickEvent([{ key: 'x', name: 'No dates' }], '2026-06-01')).toBeNull()
  })
})

describe('loadTbaYear', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('takes our matches at every event, each marked with its event, earliest first', async () => {
    const byEvent = {
      '2025isde2': [qual(1, { key: '2025isde2_qm1', time: 1742000000 })],
      '2025isde1': [qual(1, { key: '2025isde1_qm1', time: 1741000000 })],
    }
    const fetchMock = vi.fn(async (url) => ({ ok: true, status: 200, json: async () => byEvent[url.match(/event\/(\w+)\/matches/)[1]] }))
    vi.stubGlobal('fetch', fetchMock)
    const events = [
      { key: '2025isde2', name: 'ISR District Event #2' },
      { key: '2025isde1', name: 'ISR District Event #1' },
    ]
    const imported = await loadTbaYear({ key: 'k', ourTeam: '3211', events })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(imported.map((m) => [m.tbaKey, m.event])).toEqual([
      ['2025isde1_qm1', 'ISR District Event #1'],
      ['2025isde2_qm1', 'ISR District Event #2'],
    ])
  })
})
