// Keeps AttendX and the team's Todoist project in step, and copies the team
// calendar into the Gantt. Runs on a computer that is always on:
//
//   node scripts/todoist-sync.mjs --dry-run   # show what would change
//   node scripts/todoist-sync.mjs             # sync every 3 minutes
//
// With a `playground` part in the settings it also copies the progress students
// make in the training ground on the team's website (see lib/playground-sync.mjs):
//
//   node scripts/todoist-sync.mjs --playground --dry-run   # only that, and only show it
//
// Settings go in scripts/data/sync.json (not in git - see sync.example.json).
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { initializeApp, cert } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { planSync } from './lib/todoist-plan.mjs'
import { parseIcs } from './lib/ics.mjs'
import { liveRead } from './lib/live-read.mjs'
import { playgroundSync } from './lib/playground-sync.mjs'

const dryRun = process.argv.includes('--dry-run')
const playgroundOnly = process.argv.includes('--playground')
const config = JSON.parse(readFileSync(new URL('./data/sync.json', import.meta.url), 'utf8'))
initializeApp({ credential: cert(JSON.parse(readFileSync(config.serviceAccountFile, 'utf8'))) })
const team = getFirestore().doc(`teams/${config.teamId}`)

// What the sync needs from AttendX, kept up to date instead of read every round.
const live = {
  tasks: liveRead(team.collection('tasks')),
  students: liveRead(team.collection('students')),
  statuses: liveRead(team.collection('settings').doc('tasks')),
  products: liveRead(team.collection('settings').doc('products')),
  seasonPlan: liveRead(team.collection('settings').doc('seasonPlan')),
}

async function api(path, options = {}) {
  const res = await fetch(`https://api.todoist.com/api/v1${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${config.todoistToken}`, 'Content-Type': 'application/json', ...options.headers },
  })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`Todoist ${res.status} on ${path}`)
  return res.status === 204 ? {} : res.json()
}

// Changing a task ignores an empty date, so taking the date off has to go
// through Todoist's sync commands.
async function sendFields(taskId, { due_date: day, ...fields }) {
  if (day) fields.due_date = day
  if (Object.keys(fields).length) await api(`/tasks/${taskId}`, { method: 'POST', body: JSON.stringify(fields) })
  if (day !== null) return
  const uuid = randomUUID()
  const res = await api('/sync', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `commands=${encodeURIComponent(JSON.stringify([{ type: 'item_update', uuid, args: { id: taskId, due: null } }]))}` })
  if (res?.sync_status?.[uuid] !== 'ok') throw new Error(`Todoist did not take the date off ${taskId}`)
}

// Read by the WhatsApp bot on this computer: when the sync last worked, and the
// season's events. Not in git.
const statusFile = new URL('./data/sync-status.json', import.meta.url)
function noteStatus(fields) {
  let before = {}
  try {
    before = JSON.parse(readFileSync(statusFile, 'utf8'))
  } catch {
    // first run
  }
  writeFileSync(statusFile, JSON.stringify({ ...before, ...fields }, null, 2))
}

// Every page of a list.
async function list(path) {
  const all = []
  let cursor = ''
  do {
    const sep = path.includes('?') ? '&' : '?'
    const page = await api(`${path}${sep}limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)
    if (!page) throw new Error(`Todoist could not find ${path}`)
    all.push(...page.results)
    cursor = page.next_cursor
  } while (cursor)
  return all
}

// Finished tasks stay in AttendX, and more pile up all season. They only need a
// look now and then, in case one was deleted in Todoist.
const RECHECK_DONE_MS = 60 * 60000
const doneChecked = new Map() // todoistId -> when

// Only documents that differ are written, to stay within Firestore's free quota.
let lastNoted = 0
async function syncTasks() {
  const project = config.todoistProjectId
  const [tasks, sections, people, taskSnap, studentSnap, statusSnap, productSnap] = await Promise.all([
    list(`/tasks?project_id=${project}`),
    list(`/sections?project_id=${project}`),
    list(`/projects/${project}/collaborators`),
    live.tasks.read(),
    live.students.read(),
    live.statuses.read(),
    live.products.read(),
  ])
  const statuses = statusSnap.data()?.statuses?.length ? statusSnap.data().statuses : [{ id: 'todo' }, { id: 'doing' }, { id: 'done', done: true }]
  const all = taskSnap.docs.map((d) => ({ ...d.data(), id: d.id, updateTime: d.updateTime }))
  const docs = all.filter((d) => d.source === 'todoist')

  const open = new Set(tasks.map((t) => t.id))
  const gone = {}
  for (const doc of docs.filter((d) => !open.has(d.todoistId))) {
    const settled = doc.sync?.done && statuses.find((s) => s.id === doc.statusId)?.done
    if (settled && Date.now() - (doneChecked.get(doc.todoistId) || 0) < RECHECK_DONE_MS) continue
    const task = await api(`/tasks/${doc.todoistId}`)
    doneChecked.set(doc.todoistId, Date.now())
    if (!task || task.is_deleted || task.project_id !== project) gone[doc.todoistId] = 'deleted'
    else if (task.checked) gone[doc.todoistId] = 'done'
  }

  const plan = planSync({
    tasks, sections, people, docs, statuses, gone,
    own: all.filter((d) => d.source !== 'todoist'),
    students: studentSnap.docs.map((d) => ({ id: d.id, fullName: d.data().fullName })),
    divisions: productSnap.data()?.divisions || [],
    divisionBySection: config.divisionBySection || {},
  })
  if (dryRun) return console.log(JSON.stringify(plan, null, 2))

  // Todoist first: if saving to AttendX then fails, the next round reads the
  // same values back from Todoist and nothing is lost.
  for (const op of plan.todoist) {
    if (op.type === 'labels') await api(`/tasks/${op.taskId}`, { method: 'POST', body: JSON.stringify({ labels: op.labels }) })
    else if (op.type === 'fields') await sendFields(op.taskId, op.fields)
    else await api(`/tasks/${op.taskId}/close`, { method: 'POST' })
  }
  // The app sorts on these as ISO text, not Firestore timestamps (see writeTask in src/lib/tasks.js).
  const now = new Date().toISOString()
  for (const { id, isNew, data } of plan.writes) {
    const ref = team.collection('tasks').doc(id)
    const fields = { ...data, updatedBy: 'todoist-sync', updatedAt: now }
    try {
      if (isNew) await ref.create({ ...fields, createdAt: now })
      // Refused if a student changed it since it was read; the next round retries.
      else await ref.update(fields, { lastUpdateTime: all.find((d) => d.id === id).updateTime })
    } catch (err) {
      console.warn(`Skipped ${id} this round: ${err.message}`)
    }
  }
  // Added in Todoist, then linked. If the link isn't saved, the next round finds
  // the new task by its title (see planSync) instead of adding it again.
  let added = 0
  for (const { id, task, data } of plan.creates) {
    try {
      const created = await api('/tasks', { method: 'POST', body: JSON.stringify({ ...task, project_id: project }) })
      if (!created?.id) throw new Error('Todoist did not add it')
      added++
      const fields = { ...data, todoistId: created.id, updatedBy: 'todoist-sync', updatedAt: now }
      await team.collection('tasks').doc(id).update(fields, { lastUpdateTime: all.find((d) => d.id === id).updateTime })
    } catch (err) {
      console.warn(`Could not finish adding ${id} to Todoist this round: ${err.message}`)
    }
  }
  for (const id of plan.deletes) await team.collection('tasks').doc(id).delete()
  // Tells the app the sync is alive. Every open app reads this on each write,
  // so only once in ten minutes.
  if (Date.now() - lastNoted > 10 * 60000) {
    await team.collection('settings').doc('todoistSync').set({ at: new Date().toISOString() })
    lastNoted = Date.now()
  }
  noteStatus({ at: new Date().toISOString() })
  console.log(`${new Date().toLocaleTimeString()} tasks: ${plan.writes.length} saved, ${plan.deletes.length} removed, ${plan.todoist.length} sent to Todoist, ${added} added there`)
}

async function syncCalendar() {
  if (!config.calendarIcsUrl) return
  const res = await fetch(config.calendarIcsUrl)
  if (!res.ok) throw new Error(`Calendar ${res.status}`)
  const events = parseIcs(await res.text()).filter((e) => e.end >= config.seasonStart && e.start <= config.seasonEnd)
  if (dryRun) return console.log(events)
  noteStatus({ events })
  const before = (await live.seasonPlan.read()).data()?.events
  const same = before?.length === events.length && events.every((e, i) => e.title === before[i].title && e.start === before[i].start && e.end === before[i].end)
  if (!same) await team.collection('settings').doc('seasonPlan').set({ events })
}

const playground = config.playground && playgroundSync({ team, students: live.students, settings: config.playground, dryRun })
if (playgroundOnly && !playground) throw new Error('Add a "playground" part to sync.json first (see sync.example.json)')
async function syncPlayground() {
  await playground?.run()
}

async function round() {
  for (const step of playgroundOnly ? [syncPlayground] : [syncTasks, syncCalendar, syncPlayground]) {
    try {
      await step()
    } catch (err) {
      console.error(`${step.name}: ${err.message}`)
    }
  }
}

await round()
if (dryRun) {
  // Otherwise the open connections keep the program running.
  for (const source of Object.values(live)) source.close()
  playground?.close()
} else {
  const again = () => setTimeout(async () => { await round(); again() }, (config.everyMinutes || 3) * 60000)
  again()
}
