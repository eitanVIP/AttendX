// Works out what the website's training ground should look like in AttendX.
// Pure: it gets everything already read and returns what to write.
//
// Each world is one certification that requires two trainings: its missions
// (with every mission as a sub-training) and the practical check a mentor
// approves on the website. The website decides who has completed them.
import { MISSIONS, WORLDS } from './playground-worlds.mjs'

export const SOURCE = 'playground'

// The missions of one world in the order they are played, following `prev`.
function inOrder(catalog, world) {
  const ids = Object.keys(catalog.prev).filter((id) => catalog.world[id] === world)
  const next = new Map(ids.map((id) => [catalog.prev[id], id]))
  const ordered = []
  for (let id = next.get(''); id && !ordered.includes(id); id = next.get(id)) ordered.push(id)
  return [...ordered, ...ids.filter((id) => !ordered.includes(id))]
}

const inDivision = (student, division) =>
  !division || (student.divisions || [student.division]).includes(division)

// Every document the training ground needs, with `who` holds each one.
function wanted({ catalog, divisionByWorld, players, students }) {
  const docs = []
  for (const world of Object.keys(WORLDS)) {
    const missions = inOrder(catalog, world)
    const license = missions.find((id) => catalog.lic[id])
    if (!license) continue
    const names = WORLDS[world]
    const scope = { scopeDivision: divisionByWorld[world] || null, scopeSubdivision: null }
    const holders = (test) => [...new Set(players.filter(test).map((p) => p.studentId))].sort()
    const training = { ...scope, category: 'training', targetCount: null, targetDate: null, source: SOURCE }
    const missionsId = `playground-${world}-missions`
    const checkId = `playground-${world}-check`
    docs.push({
      id: missionsId,
      data: { ...training, name: `מגרש האימונים: ${names.name}`, nameEn: `Playground: ${names.nameEn}` },
      // The license test opens only after every other mission, so passing it
      // means the world is done - also when a mission is added to it later.
      who: holders((p) => p.m[license]),
    })
    for (const id of missions) {
      const [name, nameEn] = MISSIONS[id] || [id, id]
      docs.push({
        id: `playground-mission-${id}`,
        data: { ...training, name, nameEn, parentTrainingId: missionsId },
        who: holders((p) => p.m[id]),
      })
    }
    docs.push({
      id: checkId,
      data: { ...training, name: `משימה מעשית: ${names.name}`, nameEn: `Workshop check: ${names.nameEn}` },
      who: holders((p) => p.lic[license]),
    })
    docs.push({
      id: `playground-${world}`,
      data: {
        ...scope,
        category: 'professional',
        targetDate: null,
        targetCount: students.filter((s) => s.status !== 'inactive' && inDivision(s, scope.scopeDivision)).length,
        requiredTrainingIds: [missionsId, checkId],
        source: SOURCE,
        name: names.license,
        nameEn: names.licenseEn,
      },
      who: null, // earned by itself once both trainings are done
    })
  }
  return docs
}

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x))

// catalog: the website's config/missions. accounts: its users ({ id, name,
// username, role }). progress: { [uid]: { m, lic } }. links: AttendX's
// siteAccounts docs, where a mentor sets `studentId`.
export function planPlayground({ catalog, accounts, progress, links, students, trainings, divisions, divisionByWorld = {}, now = Date.now() }) {
  // Nothing read is never the same as nobody having done anything: writing
  // that would clear everyone's completions.
  if (!catalog || !Object.keys(catalog.prev || {}).length) throw new Error('The website has no mission list')
  if (!accounts.length) throw new Error('The website returned no accounts')
  if (!students.length) throw new Error('AttendX returned no students')
  const unknown = Object.values(divisionByWorld).filter((d) => d && !divisions.includes(d))
  if (unknown.length) throw new Error(`Not a division in AttendX: ${unknown.join(', ')}`)

  const playing = accounts.filter((a) => a.role === 'student')
  const linkOf = new Map(links.map((l) => [l.id, l]))
  const roster = new Set(students.map((s) => s.id))
  const players = playing
    .map((a) => ({ studentId: linkOf.get(a.id)?.studentId, m: progress[a.id]?.m || {}, lic: progress[a.id]?.lic || {} }))
    .filter((p) => roster.has(p.studentId))

  const existing = new Map(trainings.map((t) => [t.id, t]))
  const plan = { creates: [], completions: [], accounts: [], removedAccounts: [] }
  wanted({ catalog, divisionByWorld, players, students }).forEach(({ id, data, who }, i) => {
    const doc = existing.get(id)
    // Names, dates and divisions can be edited in AttendX, so they are only set once.
    if (!doc) plan.creates.push({ id, data: { ...data, completedStudentIds: who || [], order: now + i } })
    else if (who && !sameSet(doc.completedStudentIds || [], who)) {
      const before = doc.completedStudentIds || []
      plan.completions.push({
        id,
        name: doc.name,
        completedStudentIds: who,
        added: who.filter((s) => !before.includes(s)),
        removed: before.filter((s) => !who.includes(s)),
      })
    }
  })

  for (const { id, name = '', username = '' } of playing) {
    const link = linkOf.get(id)
    if (!link || link.name !== name || link.username !== username) plan.accounts.push({ id, isNew: !link, data: { name, username } })
  }
  const known = new Set(playing.map((a) => a.id))
  plan.removedAccounts = links.filter((l) => !known.has(l.id)).map((l) => l.id)
  return plan
}

// The plan in words, for checking it before anything is written.
export function describePlan(plan, { students, links }) {
  const nameOf = new Map(students.map((s) => [s.id, s.fullName]))
  const names = (ids) => ids.map((id) => nameOf.get(id) || id).join(', ')
  const waiting = [...links.filter((l) => !nameOf.has(l.studentId) && !plan.removedAccounts.includes(l.id)), ...plan.accounts.filter((a) => a.isNew).map((a) => a.data)]
  return [
    ...plan.creates.map(({ data }) => {
      const kind = data.category === 'professional' ? 'certification' : data.parentTrainingId ? 'sub-training' : 'training'
      const done = data.completedStudentIds.length ? `, completed by ${names(data.completedStudentIds)}` : ''
      return `Add ${kind} "${data.name}" (${data.scopeDivision || 'everyone'})${done}`
    }),
    ...plan.completions.map(({ name, added, removed }) =>
      [`"${name}":`, added.length && `mark ${names(added)}`, removed.length && `unmark ${names(removed)}`].filter(Boolean).join(' ')
    ),
    ...plan.accounts.filter((a) => a.isNew).map((a) => `Add website account @${a.data.username} (${a.data.name})`),
    ...plan.accounts.filter((a) => !a.isNew).map((a) => `Rename website account to @${a.data.username} (${a.data.name})`),
    ...(plan.removedAccounts.length ? [`Remove ${plan.removedAccounts.length} website accounts that are gone`] : []),
    `Website accounts not matched to a student yet: ${waiting.map((a) => `@${a.username}`).join(', ') || 'none'}`,
  ]
}
