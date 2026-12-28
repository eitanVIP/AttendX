import { describe, expect, it } from 'vitest'
import { describePlan, planPlayground } from './playground-plan.mjs'
import { MISSIONS, WORLDS } from './playground-worlds.mjs'

const catalog = {
  prev: { p1: '', p2: 'p1', plic: 'p2', s1: '', slic: 's1' },
  world: { p1: 'prog', p2: 'prog', plic: 'prog', s1: 'shop', slic: 'shop' },
  lic: { plic: true, slic: true },
}
const done = { stars: 3 }
const base = {
  catalog,
  accounts: [
    { id: 'u1', name: 'Dana Levi', username: 'dana', role: 'student' },
    { id: 'u2', name: 'Noa Cohen', username: 'noa', role: 'student' },
    { id: 'u3', name: 'A Mentor', username: 'mentor', role: 'mentor' },
  ],
  progress: { u1: { m: { p1: done, p2: done, plic: done }, lic: { plic: { by: 'u3' } } }, u2: { m: { p1: done }, lic: {} } },
  links: [
    { id: 'u1', name: 'Dana Levi', username: 'dana', studentId: 's1' },
    { id: 'u2', name: 'Noa Cohen', username: 'noa', studentId: 's2' },
  ],
  students: [
    { id: 's1', fullName: 'Dana Levi', divisions: ['Control'], status: 'active' },
    { id: 's2', fullName: 'Noa Cohen', divisions: ['Mechanics'], status: 'active' },
  ],
  trainings: [],
  divisions: ['Control', 'Mechanics'],
  divisionByWorld: { prog: 'Control' },
  now: 1000,
}
// AttendX once the first round has been written.
const written = planPlayground(base).creates.map(({ id, data }) => ({ id, ...data }))
const settled = { ...base, trainings: written }
const change = (over) => planPlayground({ ...settled, ...over }).completions.map(({ id, completedStudentIds }) => [id, completedStudentIds])

describe('planPlayground', () => {
  it('makes a world into a certification that needs its missions and the practical check', () => {
    const byId = Object.fromEntries(written.map((t) => [t.id, t]))
    expect(byId['playground-prog']).toMatchObject({
      category: 'professional',
      scopeDivision: 'Control',
      targetCount: 1,
      requiredTrainingIds: ['playground-prog-missions', 'playground-prog-check'],
    })
    expect(byId['playground-prog-missions'].completedStudentIds).toEqual(['s1'])
    expect(byId['playground-prog-check'].completedStudentIds).toEqual(['s1'])
    expect(byId['playground-mission-p1']).toMatchObject({ parentTrainingId: 'playground-prog-missions', completedStudentIds: ['s1', 's2'] })
    expect(byId['playground-shop']).toMatchObject({ scopeDivision: null, targetCount: 2 })
  })
  it('lists missions in the order they are played', () => {
    expect(written.filter((t) => t.parentTrainingId === 'playground-prog-missions').map((t) => t.id)).toEqual(['p1', 'p2', 'plic'].map((id) => `playground-mission-${id}`))
  })
  it('writes nothing when nothing changed, also after a rename in AttendX', () => {
    const renamed = written.map((t) => ({ ...t, name: 'Mine', scopeDivision: null }))
    expect(planPlayground({ ...settled, trainings: renamed })).toEqual({ creates: [], completions: [], accounts: [], removedAccounts: [] })
  })
  it('takes the check away when a mentor takes the license back', () => {
    expect(change({ progress: { ...base.progress, u1: { ...base.progress.u1, lic: {} } } })).toEqual([['playground-prog-check', []]])
  })
  it('keeps the missions done when a mission is added to the world later', () => {
    const grown = { prev: { ...catalog.prev, p3: 'p2', plic: 'p3' }, world: { ...catalog.world, p3: 'prog' }, lic: catalog.lic }
    const plan = planPlayground({ ...settled, catalog: grown })
    expect(plan.creates.map((c) => c.id)).toEqual(['playground-mission-p3'])
    expect(plan.completions).toEqual([])
  })
  it('undoes a tick made by hand', () => {
    const ticked = written.map((t) => (t.id === 'playground-shop-check' ? { ...t, completedStudentIds: ['s2'] } : t))
    expect(change({ trainings: ticked })).toEqual([['playground-shop-check', []]])
  })
  it('copies nothing for an account no mentor matched, or matched to a deleted student', () => {
    for (const link of [{ id: 'u2', name: 'Noa Cohen', username: 'noa' }, { id: 'u2', name: 'Noa Cohen', username: 'noa', studentId: 'gone' }]) {
      expect(change({ links: [base.links[0], link] })).toEqual([['playground-mission-p1', ['s1']]])
    }
  })
  it('brings in new student accounts only, without a match', () => {
    expect(planPlayground({ ...settled, links: [base.links[0]] }).accounts).toEqual([{ id: 'u2', isNew: true, data: { name: 'Noa Cohen', username: 'noa' } }])
  })
  it('follows a renamed account and forgets a removed one', () => {
    const plan = planPlayground({ ...settled, accounts: [{ ...base.accounts[0], name: 'Dana L' }] })
    expect(plan.accounts).toEqual([{ id: 'u1', isNew: false, data: { name: 'Dana L', username: 'dana' } }])
    expect(plan.removedAccounts).toEqual(['u2'])
  })
  it('stops instead of clearing everyone when something could not be read', () => {
    expect(() => planPlayground({ ...settled, catalog: undefined })).toThrow('mission list')
    expect(() => planPlayground({ ...settled, accounts: [] })).toThrow('accounts')
    expect(() => planPlayground({ ...settled, students: [] })).toThrow('students')
    expect(() => planPlayground({ ...settled, divisionByWorld: { prog: 'Contrl' } })).toThrow('Contrl')
  })
  it('says in words what would change', () => {
    const lines = describePlan(planPlayground({ ...settled, progress: {} }), settled)
    expect(lines).toContain('"משימה מעשית: תכנות": unmark Dana Levi')
    expect(lines.at(-1)).toBe('Website accounts not matched to a student yet: none')
  })
})

it('names every world and mission in both languages', () => {
  for (const names of [...Object.values(WORLDS).map(Object.values), ...Object.values(MISSIONS)]) expect(names.every(Boolean)).toBe(true)
})
