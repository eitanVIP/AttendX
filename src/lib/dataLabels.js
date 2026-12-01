import { getLang } from './i18n'

// Names that were typed into the team's data in Hebrew (divisions, their
// subdivisions, student grades) and are shown on screen in the chosen
// language: in English mode they read in English, in Hebrew mode they are left
// as typed. Only the display changes - the stored name stays what it is,
// because it is also how students, meetings and trainings are linked to a
// division.
//
// To give another name an English version, add it here.
const ENGLISH_NAMES = {
  // Divisions
  'מכאניקה': 'Mechanics',
  'בקרה': 'Control',
  'הובלה': 'Lead team',
  'אסטרטגיה': 'Strategy',
  'יק"ם': 'Community and Outreach',
  // Subdivisions
  'מידול': 'Modeling',
  'ייצור': 'Manufacturing',
  'הרכבה': 'Assembly',
  'תוכנה': 'Software',
  'חשמל': 'Electrical',
  'מדיה': 'Media',
  'יח"צ': 'PR',
  'קהילה': 'Community',
}

const HEBREW_LETTER = '\\u0590-\\u05FF'
// A whole Hebrew word only, so a name is never replaced inside a longer word.
const PATTERN = new RegExp(
  `(?<![${HEBREW_LETTER}])(${Object.keys(ENGLISH_NAMES)
    .sort((a, b) => b.length - a.length)
    .join('|')})(?![${HEBREW_LETTER}])`,
  'g'
)

// "מכאניקה" -> "Mechanics" in English mode; also works on a few names put
// together ("מכאניקה / מידול"). Anything it does not know is shown as typed.
export function dataLabel(text) {
  if (typeof text !== 'string' || !text || getLang() !== 'en') return text
  return text.replace(PATTERN, (name) => ENGLISH_NAMES[name])
}

// Hebrew school grades are letters (ט = 9th grade); in English mode they show
// as numbers.
const GRADE_NUMBERS = { א: 1, ב: 2, ג: 3, ד: 4, ה: 5, ו: 6, ז: 7, ח: 8, ט: 9, י: 10, יא: 11, יב: 12 }

export function gradeLabel(grade) {
  if (typeof grade !== 'string' || !grade || getLang() !== 'en') return grade
  const key = grade.replace(/["'״׳]/g, '').trim()
  return key in GRADE_NUMBERS ? String(GRADE_NUMBERS[key]) : grade
}

// A name that can also be given an English version (trainings, certifications,
// meetings, tasks): in English mode the optional `<field>En` is shown when it
// has been filled in, otherwise the name as typed. The stored name is never
// changed, so Hebrew mode and everything saved stay as they were.
export function localName(item, field = 'name') {
  const english = getLang() === 'en' ? item?.[`${field}En`] : ''
  return typeof english === 'string' && english.trim() ? english.trim() : item?.[field]
}

export const taskTitle = (task) => localName(task, 'title')
