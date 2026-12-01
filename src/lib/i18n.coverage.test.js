import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import he from '../locales/he'

// Every sentence written as t('...') (or <Tx text="..." />) must have a Hebrew
// entry, otherwise that spot silently stays English in Hebrew mode. Text built
// at run time (t(someVariable)) is not covered here.
const srcDir = join(dirname(fileURLToPath(import.meta.url)), '..')
// The two files that explain t() / Tx with an example in a comment.
const SKIP = [join('lib', 'i18n.js'), join('components', 'Tx.jsx')]

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    if (e.isDirectory()) return e.name === 'locales' ? [] : walk(p)
    return /\.jsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : []
  })

const QUOTED = /(?<![\w.$])t\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g
const TX = /<Tx\s+text="([^"]*)"/g
const unescape = (raw) => raw.replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\\\/g, '\\')

describe('every written t() text has a Hebrew translation', () => {
  it('has an entry for each one', () => {
    const missing = []
    for (const file of walk(srcDir)) {
      if (SKIP.some((s) => file.endsWith(s))) continue
      const text = readFileSync(file, 'utf8')
      for (const m of [...text.matchAll(QUOTED), ...text.matchAll(TX)]) {
        const key = unescape(m[1] ?? m[2])
        if (!(key in he)) missing.push(`${file.slice(srcDir.length + 1)}: ${key}`)
      }
    }
    expect(missing).toEqual([])
  })
})
