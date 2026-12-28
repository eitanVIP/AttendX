import { expect, it } from 'vitest'
import { suggestedStudent } from './siteAccounts'

const students = [{ id: 's1', fullName: 'Dana  Levi' }, { id: 's2', fullName: 'Noa Cohen' }, { id: 's3', fullName: 'Noa Cohen' }]

it('suggests the one student with the same name', () => {
  expect(suggestedStudent({ name: ' dana levi' }, students, [])?.id).toBe('s1')
})
it('suggests nobody when two share the name, it is empty, or the student is taken', () => {
  expect(suggestedStudent({ name: 'Noa Cohen' }, students, [])).toBe(null)
  expect(suggestedStudent({ name: '' }, students, [])).toBe(null)
  expect(suggestedStudent({ name: 'Dana Levi' }, students, [{ studentId: 's1' }])).toBe(null)
})
