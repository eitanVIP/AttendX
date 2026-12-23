import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { Timestamp } from 'firebase/firestore'
import { TEAM_COLLECTIONS } from './team-copy-source.mjs'
import { compareTeams, fingerprint } from './team-copy.mjs'

const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && /\.(js|jsx|mjs)$/.test(f.name)).map((f) => readFileSync(`${f.parentPath}/${f.name}`, 'utf8'))

describe('team copy', () => {
  it('covers every collection the app uses', () => {
    const used = new Set()
    for (const text of [...files('src'), ...files('scripts')]) {
      for (const m of text.matchAll(/'teams', [\w.]+, '(\w+)'/g)) used.add(m[1])
    }
    expect(used.size).toBeGreaterThan(15)
    expect([...used].filter((name) => !TEAM_COLLECTIONS.includes(name))).toEqual([])
  })

  it('cannot write to the old site: its file imports only read functions', () => {
    const text = readFileSync('scripts/lib/team-copy-source.mjs', 'utf8')
    const imports = [...text.matchAll(/^import .*$/gm)].map((m) => m[0])
    expect(imports).toEqual(["import { collection, doc, getDocFromServer, getDocsFromServer } from 'firebase/firestore'"])
  })

  it('compares data, not field order, and notices small differences', () => {
    expect(fingerprint({ a: 1, b: [{ x: null, y: 'ש' }] })).toBe(fingerprint({ b: [{ y: 'ש', x: null }], a: 1 }))
    for (const [a, b] of [[1, '1'], [null, ''], [[], {}], [{ a: null }, {}], [[1, 2], [2, 1]], [new Timestamp(1, 0), new Timestamp(1, 1)]]) {
      expect(fingerprint(a)).not.toBe(fingerprint(b))
    }
  })

  it('finds missing, different and extra records', () => {
    const from = new Map([['a', { v: 1 }], ['b', { v: 2 }], ['c', { v: 3 }]])
    const to = new Map([['a', { v: 1 }], ['b', { v: 9 }], ['d', {}]])
    expect(compareTeams(from, to)).toEqual({ missing: ['c'], different: ['b'], extra: ['d'] })
  })
})
