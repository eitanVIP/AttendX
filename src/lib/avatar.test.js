import { describe, expect, it } from 'vitest'
import { avatarColor, initials } from './avatar'

describe('initials', () => {
  it('takes the first letters of the first and last name', () => {
    expect(initials('Dana Levi')).toBe('DL')
    expect(initials('  noa  ')).toBe('N')
    expect(initials('יקיר שטיינמץ')).toBe('יש')
    expect(initials('Anna Maria Cohen')).toBe('AC')
  })

  it('shows a question mark with no name', () => {
    expect(initials('')).toBe('?')
    expect(initials()).toBe('?')
  })
})

describe('avatarColor', () => {
  it('gives the same name the same colour', () => {
    expect(avatarColor('Dana Levi')).toBe(avatarColor('Dana Levi'))
    expect(avatarColor('Dana Levi')).toMatch(/^hsl\(/)
  })
})
