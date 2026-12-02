import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ADMIN_GUIDE, STUDENT_GUIDE } from './guide'
import { ADMIN_GUIDE_HE, STUDENT_GUIDE_HE } from './guide.he'
import { GUIDE_ICON_WORDS, plainGuideText, splitIcons } from './guideIcons'

const lines = (guide) =>
  guide.flatMap((s) =>
    s.topics.flatMap((tx) => [...(tx.body || []), ...(tx.steps || []), ...(tx.tips || []), ...(tx.images || []).map((i) => i.caption || '')])
  )

describe('splitIcons', () => {
  it('turns a token into an icon part and keeps the text around it', () => {
    expect(splitIcons('Press {pencil} to edit')).toEqual(['Press ', { icon: 'pencil' }, ' to edit'])
  })

  it('handles several tokens, one at the start and one at the end', () => {
    expect(splitIcons('{check} yes {trash}')).toEqual([{ icon: 'check' }, ' yes ', { icon: 'trash' }])
  })

  it('leaves plain text and unknown braces alone', () => {
    expect(splitIcons('Hello')).toEqual(['Hello'])
    expect(splitIcons('Hi {name}')).toEqual(['Hi {name}'])
  })
})

describe('plainGuideText', () => {
  it('lets a symbol be found by the word it stands for', () => {
    expect(plainGuideText('Press {pencil}').toLowerCase()).toContain('edit')
    expect(plainGuideText('{trash}').toLowerCase()).toContain('delete')
  })
})

describe('the guide', () => {
  const all = [
    ['admin (English)', ADMIN_GUIDE],
    ['student (English)', STUDENT_GUIDE],
    ['admin (Hebrew)', ADMIN_GUIDE_HE],
    ['student (Hebrew)', STUDENT_GUIDE_HE],
  ]

  it.each(all)('%s only uses symbols that exist', (name, guide) => {
    for (const line of lines(guide)) {
      for (const match of line.matchAll(/\{(\w+)\}/g)) expect(Object.keys(GUIDE_ICON_WORDS)).toContain(match[1])
    }
  })

  it.each([
    ['admin', ADMIN_GUIDE, ADMIN_GUIDE_HE],
    ['student', STUDENT_GUIDE, STUDENT_GUIDE_HE],
  ])('the English and Hebrew %s guides have the same sections and topics', (name, en, he) => {
    expect(he.map((s) => s.id)).toEqual(en.map((s) => s.id))
    expect(he.map((s) => s.topics.length)).toEqual(en.map((s) => s.topics.length))
  })

  it.each(all)('%s: every topic has a heading and some content', (name, guide) => {
    for (const s of guide) {
      for (const tx of s.topics) {
        expect(tx.heading).toBeTruthy()
        expect((tx.body || []).length + (tx.steps || []).length).toBeGreaterThan(0)
      }
    }
  })

  it('the English and Hebrew versions use the same symbols in each topic', () => {
    const symbols = (tx) => [...[...(tx.body || []), ...(tx.steps || []), ...(tx.tips || [])].join(' ').matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
    for (const [en, he] of [
      [ADMIN_GUIDE, ADMIN_GUIDE_HE],
      [STUDENT_GUIDE, STUDENT_GUIDE_HE],
    ]) {
      en.forEach((s, i) => s.topics.forEach((tx, j) => expect(symbols(he[i].topics[j]), tx.heading).toEqual(symbols(tx))))
    }
  })

  it.each(all)('%s: every screenshot it shows exists in public/guide', (name, guide) => {
    for (const section of guide) {
      for (const tx of section.topics) {
        for (const img of tx.images || []) expect(existsSync(join(process.cwd(), 'public', img.src)), img.src).toBe(true)
      }
    }
  })

  it('the English and Hebrew guides show the same screenshots in each topic', () => {
    const srcs = (tx) => (tx.images || []).map((i) => i.src)
    for (const [en, he] of [
      [ADMIN_GUIDE, ADMIN_GUIDE_HE],
      [STUDENT_GUIDE, STUDENT_GUIDE_HE],
    ]) {
      en.forEach((s, i) => s.topics.forEach((tx, j) => expect(srcs(he[i].topics[j]), tx.heading).toEqual(srcs(tx))))
    }
  })
})
