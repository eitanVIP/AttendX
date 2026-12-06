import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import he from '../locales/he'
import { dateLocale, getLang, isLang, isTranslatedPath, langDir, registerDictionary, setLang, t } from './i18n'

beforeAll(() => registerDictionary('he', he))

afterEach(() => setLang('en'))

const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

describe('t', () => {
  it('returns the English text as written', () => {
    expect(t('Log out')).toBe('Log out')
  })

  it('fills in variables', () => {
    expect(t('Hi {name}, you have {n} tasks', { name: 'Noa', n: 3 })).toBe('Hi Noa, you have 3 tasks')
  })

  it('leaves an unknown variable visible instead of printing undefined', () => {
    expect(t('Hi {name}', {})).toBe('Hi {name}')
  })

  it('shows English for text that has no Hebrew yet', () => {
    setLang('he')
    expect(t('Some text nobody translated')).toBe('Some text nobody translated')
  })

  it('translates and fills variables in Hebrew', () => {
    setLang('he')
    const key = Object.keys(he).find((k) => k.includes('{'))
    if (!key) return // no dictionary entry uses a variable yet
    const vars = Object.fromEntries(placeholders(key).map((p) => [p, `<${p}>`]))
    const out = t(key, vars)
    for (const p of placeholders(key)) expect(out).toContain(`<${p}>`)
  })
})

describe('language settings', () => {
  it('knows the languages and their direction', () => {
    expect(isLang('he')).toBe(true)
    expect(isLang('fr')).toBe(false)
    expect(langDir('he')).toBe('rtl')
    expect(langDir('en')).toBe('ltr')
  })

  it('falls back to English for an unknown language', () => {
    expect(setLang('fr')).toBe('en')
    expect(getLang()).toBe('en')
  })

  it('picks the date locale from the language', () => {
    expect(dateLocale()).toBe('en')
    setLang('he')
    expect(dateLocale()).toBe('he-IL')
  })
})

describe('which pages are translated', () => {
  it('covers the student pages and the admin pages', () => {
    const student = ['/student-login', '/log-hours', '/my-tasks', '/my-profile', '/streaks', '/help']
    const admin = ['/', '/login', '/tasks', '/students', '/students/abc', '/settings', '/settings/log', '/guide', '/orders/purchases', '/sessions']
    for (const path of [...student, ...admin]) expect(isTranslatedPath(path), path).toBe(true)
  })

  it('does not match a path that merely starts with the same letters', () => {
    expect(isTranslatedPath('/helpdesk')).toBe(false)
    expect(isTranslatedPath('/studentsfoo')).toBe(false)
  })
})

describe('Hebrew dictionary', () => {
  it('has a non-empty translation for every entry', () => {
    for (const [key, value] of Object.entries(he)) expect(value.trim(), key).not.toBe('')
  })

  it('keeps the same {variables} as the English text', () => {
    for (const [key, value] of Object.entries(he)) expect(placeholders(value), key).toEqual(placeholders(key))
  })
})

// A file that calls t() without importing it only fails when that page is
// opened (the build and the linter do not notice), so check every source file.
describe('every file that calls t() imports it', () => {
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = join(dir, e.name)
      return e.isDirectory() ? walk(p) : /\.(jsx?|mjs)$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : []
    })
  const srcDir = join(dirname(fileURLToPath(import.meta.url)), '..')

  it('has the import wherever t( is used', () => {
    const missing = walk(srcDir).filter((file) => {
      if (file.endsWith(join('lib', 'i18n.js'))) return false
      const text = readFileSync(file, 'utf8')
      const usesT = /[^\w.$]t\(\s*['"`]/.test(text)
      const imports = /import\s*\{[^}]*\bt\b[^}]*\}\s*from\s*['"][^'"]*i18n['"]/.test(text)
      return usesT && !imports
    })
    expect(missing).toEqual([])
  })
})
