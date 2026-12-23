import { describe, expect, it } from 'vitest'
import { groupIdOf, groupSeason, seasonNow } from './seasonGroups'

const ev = (title, start = '2027-01-10', end = start) => ({ title, start, end })

describe('groupIdOf', () => {
  it.each([
    ['רובוט א-CAD', 'robotA'],
    ['שיחת לקחים מרובוט א', 'robotA'],
    ['הרכבה רובוט ב', 'robotB'],
    ['סרטוט רובוט תחרות', 'robotComp'],
    ['תחרות פרגונל', 'events'],
    ['אזורת - דיס 4 - חדרה', 'events'],
    ['דד ליין אוטונומי ראשי', 'events'],
    ['דדליין 22:00 – הגשת FIRST Impact Award', 'events'],
    ['שיפור הרובוט לתחרות', 'improve'],
    ['חלק מגרש ראשי', 'field'],
    ['רשימה של יכולות רובוט', 'other'],
    ['רפלקציה לתחרות', 'other'],
  ])('%s', (title, group) => expect(groupIdOf(ev(title))).toBe(group))
})

describe('groupSeason', () => {
  it('keeps every event once and leaves out empty groups', () => {
    const groups = groupSeason([ev('Kickoff'), ev('רובוט א'), ev('ארצית-ירושלים')])
    expect(groups.map((g) => g.id)).toEqual(['events', 'robotA', 'other'])
    expect(groups.flatMap((g) => g.events)).toHaveLength(3)
  })
})

describe('seasonNow', () => {
  const events = [ev('Kickoff', '2027-01-09'), ev('ייצור רובוט א', '2027-01-17', '2027-01-18'), ev('אזורית תל אביב', '2027-03-03', '2027-03-04')]
  it('names the next event before the season', () => {
    expect(seasonNow(events, '2027-01-01')).toEqual({ stages: [], next: { title: 'Kickoff', days: 8 }, competition: { title: 'אזורית תל אביב', days: 61 } })
  })
  it('names the running stage, and a competition while it is on', () => {
    expect(seasonNow(events, '2027-01-18').stages).toEqual(['Robot A'])
    expect(seasonNow(events, '2027-03-04').competition.days).toBe(0)
  })
  it('has nothing left after the season', () => {
    expect(seasonNow(events, '2027-06-01')).toEqual({ stages: [], next: null, competition: null })
  })
})
