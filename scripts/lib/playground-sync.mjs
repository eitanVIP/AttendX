// Copies progress from the training ground on the team's website into AttendX
// (see playground-plan.mjs for what becomes what). One way: the website is
// only ever read, through its own key and its own connection.
import { readFileSync } from 'node:fs'
import { initializeApp, cert } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { liveRead } from './live-read.mjs'
import { describePlan, planPlayground } from './playground-plan.mjs'

const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }))

// `students` is the main sync's own live copy, so it isn't read twice.
export function playgroundSync({ team, students, settings, dryRun }) {
  const key = JSON.parse(readFileSync(settings.serviceAccountFile, 'utf8'))
  const site = getFirestore(initializeApp({ credential: cert(key), projectId: key.project_id }, 'website'))
  const live = {
    catalog: liveRead(site.collection('config').doc('missions')),
    accounts: liveRead(site.collection('users')),
    progress: liveRead(site.collection('progress')),
    team: liveRead(team),
    trainings: liveRead(team.collection('trainings')),
    links: liveRead(team.collection('siteAccounts')),
  }

  async function run() {
    const [catalog, accounts, progress, teamSnap, trainings, links, studentSnap] = await Promise.all([
      live.catalog.read(),
      live.accounts.read(),
      live.progress.read(),
      live.team.read(),
      live.trainings.read(),
      live.links.read(),
      students.read(),
    ])
    const input = {
      catalog: catalog.data(),
      accounts: rows(accounts),
      progress: Object.fromEntries(progress.docs.map((d) => [d.id, d.data()])),
      links: rows(links),
      students: rows(studentSnap),
      trainings: rows(trainings),
      divisions: teamSnap.data()?.divisions || [],
      divisionByWorld: settings.divisionByWorld,
    }
    const plan = planPlayground(input)
    if (dryRun) return console.log(['Playground, nothing is written:', ...describePlan(plan, input)].join('\n  '))

    const batch = team.firestore.batch()
    for (const { id, data } of plan.creates) batch.create(team.collection('trainings').doc(id), data)
    for (const { id, completedStudentIds } of plan.completions) batch.update(team.collection('trainings').doc(id), { completedStudentIds })
    // merge: `studentId` on the same doc is the mentor's.
    for (const { id, data } of plan.accounts) batch.set(team.collection('siteAccounts').doc(id), data, { merge: true })
    for (const id of plan.removedAccounts) batch.delete(team.collection('siteAccounts').doc(id))
    const count = plan.creates.length + plan.completions.length + plan.accounts.length + plan.removedAccounts.length
    if (count) await batch.commit()
    // No names here: this runs all day in a window others may see.
    console.log(`${new Date().toLocaleTimeString()} playground: ${count} saved`)
  }

  return { run, close: () => Object.values(live).forEach((source) => source.close()) }
}
