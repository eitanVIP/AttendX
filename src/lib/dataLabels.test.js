import { afterEach, describe, expect, it } from 'vitest'
import { dataLabel, gradeLabel, localName, taskTitle } from './dataLabels'
import { setLang } from './i18n'

afterEach(() => setLang('en'))

describe('division names in English mode', () => {
  it('shows the English name for each division', () => {
    expect(dataLabel('מכאניקה')).toBe('Mechanics')
    expect(dataLabel('בקרה')).toBe('Control')
    expect(dataLabel('הובלה')).toBe('Lead team')
    expect(dataLabel('אסטרטגיה')).toBe('Strategy')
    expect(dataLabel('יק"ם')).toBe('Community and Outreach')
  })

  it('shows the English name for subdivisions', () => {
    expect(dataLabel('מידול')).toBe('Modeling')
    expect(dataLabel('הרכבה')).toBe('Assembly')
  })

  it('translates names put together in one text', () => {
    expect(dataLabel('מכאניקה / מידול')).toBe('Mechanics / Modeling')
    expect(dataLabel('מכאניקה (מידול), בקרה')).toBe('Mechanics (Modeling), Control')
  })

  it('leaves a name it does not know as typed', () => {
    expect(dataLabel('תכנות')).toBe('תכנות')
    expect(dataLabel('Electrical')).toBe('Electrical')
  })

  it('does not change a longer Hebrew word that merely contains a name', () => {
    expect(dataLabel('הכשרות מכאניקה')).toBe('הכשרות Mechanics')
    expect(dataLabel('מכאניקות')).toBe('מכאניקות')
  })

  it('passes empty or non-text values through', () => {
    expect(dataLabel('')).toBe('')
    expect(dataLabel(undefined)).toBeUndefined()
    expect(dataLabel(null)).toBeNull()
  })
})

describe('in Hebrew mode', () => {
  it('leaves names exactly as typed', () => {
    setLang('he')
    expect(dataLabel('מכאניקה')).toBe('מכאניקה')
    expect(gradeLabel('ט')).toBe('ט')
  })
})

describe('grades', () => {
  it('shows Hebrew grade letters as numbers in English', () => {
    expect(gradeLabel('ט')).toBe('9')
    expect(gradeLabel('י')).toBe('10')
    expect(gradeLabel('יא')).toBe('11')
    expect(gradeLabel('י"ב')).toBe('12')
    expect(gradeLabel('יב')).toBe('12')
  })

  it('leaves anything else as it is', () => {
    expect(gradeLabel('')).toBe('')
    expect(gradeLabel('9')).toBe('9')
    expect(gradeLabel(undefined)).toBeUndefined()
  })
})

describe('names with an English version', () => {
  const training = { name: 'הכשרת גרפיקה', nameEn: 'Basic graphics training' }

  it('shows the English name in English mode', () => {
    expect(localName(training)).toBe('Basic graphics training')
  })

  it('shows the name as typed in Hebrew mode', () => {
    setLang('he')
    expect(localName(training)).toBe('הכשרת גרפיקה')
  })

  it('falls back to the name as typed when there is no English one (or it is blank)', () => {
    expect(localName({ name: 'הכשרה' })).toBe('הכשרה')
    expect(localName({ name: 'הכשרה', nameEn: '   ' })).toBe('הכשרה')
  })

  it('works for task titles and trims the English one', () => {
    expect(taskTitle({ title: 'לסדר את המגרש', titleEn: ' Tidy the field ' })).toBe('Tidy the field')
    expect(taskTitle({ title: 'לסדר את המגרש' })).toBe('לסדר את המגרש')
  })

  it('copes with nothing at all', () => {
    expect(localName(undefined)).toBeUndefined()
    expect(localName(null)).toBeUndefined()
  })
})
