// Puts a MADE-UP team ("Demo Robotics", team 9001) into the local Firestore
// emulator, for taking the guide's screenshots (public/guide/*.jpg) - so the
// guide can be re-shot whenever the site changes without ever showing real
// students. Nothing here touches the live site: it writes through
// scripts/lib/firestore-rest.mjs, which can only reach 127.0.0.1.
//
//   node scripts/seed-demo-team.mjs            create the demo team and make it the one the emulator's signed-in
//                                              admin sees (adds a membership, sets their active team)
//   node scripts/seed-demo-team.mjs --remove   delete the demo team and go back to another of their teams
//
// Start the emulator first (npm run emulators). Then:
//   admin pages  - sign in as usual; the demo team is already the active one
//   student pages - student sign-in with team 9001 and the student code below
//
// All dates are relative to today, so the screenshots always look current.

import { EMULATOR_HOST, emulatorDelete, emulatorIsUp, emulatorWrite } from './lib/firestore-rest.mjs'

const TEAM = '9001'
export const DEMO_STUDENT_CODE = 'demo-student'
const BASE = `http://${EMULATOR_HOST}/v1/projects/demo-attendx/databases/(default)/documents`
const OWNER = { Authorization: 'Bearer owner' }

const day = (offset) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return d.toISOString().slice(0, 10)
}
const at = (offset, hour = 15) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  d.setHours(hour, 0, 0, 0)
  return d.toISOString()
}

const DIVISIONS = ['Mechanical', 'Electrical', 'Software', 'Outreach']
const SUBS = { Mechanical: ['CAD', 'Machining'], Electrical: ['Wiring'], Software: ['Vision'], Outreach: ['Media'] }

// id, name, division, subdivision, grade (Hebrew school-year letters), plan, status, task lead
const STUDENTS = [
  ['alex', 'Alex Rivera', 'Mechanical', 'CAD', 'יב', 'Plan A', 'active', false],
  ['maya', 'Maya Cohen', 'Software', 'Vision', 'יא', 'Plan A', 'active', false],
  ['noah', 'Noah Levi', 'Electrical', 'Wiring', 'י', 'Plan A', 'active', false],
  ['priya', 'Priya Shah', 'Mechanical', 'Machining', 'יא', 'Plan B', 'active', false],
  ['liam', 'Liam Chen', 'Software', 'Vision', 'ט', 'Plan B', 'active', false],
  ['sofia', 'Sofia Martins', 'Outreach', 'Media', 'י', 'Plan B', 'active', false],
  ['zoe', 'Zoe Kim', 'Electrical', 'Wiring', 'יב', 'Plan A', 'active', true],
  ['ethan', 'Ethan Brooks', 'Software', 'Vision', 'ט', 'Plan A', 'active', false],
  ['hana', 'Hana Park', 'Mechanical', 'CAD', 'ט', 'Plan B', 'active', false],
  ['omar', 'Omar Haddad', 'Outreach', 'Media', 'יא', 'Plan A', 'active', false],
  ['lena', 'Lena Fischer', 'Electrical', 'Wiring', 'י', 'Plan B', 'active', false],
  ['jonah', 'Jonah Katz', 'Mechanical', 'Machining', 'יב', 'Plan B', 'inactive', false],
]

const STATUSES = [
  { id: 'todo', name: 'To do' },
  { id: 'doing', name: 'Doing' },
  { id: 'blocked', name: 'Blocked', blocked: true },
  { id: 'done', name: 'Done', done: true },
]

// A small repeatable pattern so attendance looks real without being random.
const MARKS = ['present', 'present', 'present', 'late', 'present', 'absent', 'present', 'excused', 'present', 'present']
const markFor = (s, i) => MARKS[(s * 3 + i * 7) % MARKS.length]

function build() {
  const docs = []
  const put = (path, data) => docs.push({ path, data })

  put(`teams/${TEAM}`, {
    name: 'Demo Robotics',
    code: 'demo-admin-code',
    studentCode: DEMO_STUDENT_CODE,
    divisions: DIVISIONS,
    subdivisionsByDivision: SUBS,
    colorPrimary: '#0b89dd',
    attendancePlans: [
      { name: 'Plan A', perWeek: 3 },
      { name: 'Plan B', perWeek: 1 },
    ],
    minAttendancePercent: 60,
    weekStartsOn: 0,
    skippedWeeks: [],
    attendanceFlagWeeks: 2,
    streakResetDays: 7,
    logRetentionDays: 30,
    currencyRates: { USD: 1, NIS: 3.13 },
    preferredCurrency: 'USD',
    totalBudget: 5000,
    categoryBudgets: {},
    categories: ['Electrical', 'Mechanical', 'Software'],
    subcategories: {},
    consumableCategories: [],
    suppliers: [],
    productTypes: [],
  })

  STUDENTS.forEach(([id, fullName, division, sub, grade, plan, status, lead], i) => {
    put(`teams/${TEAM}/students/demo-${id}`, {
      fullName,
      divisions: [division],
      subdivisions: { [division]: [sub] },
      grade,
      plan,
      status,
      notes: '',
      order: i,
      taskLead: lead,
      trainingStreak: (i % 4) + 1,
      trainingStreakUpdatedAt: at(-1),
      communityStreak: i % 3,
    })
  })

  const ids = STUDENTS.map(([id]) => `demo-${id}`)
  const sessions = [
    // [days ago, description, applies to, optional]
    [-35, 'Build meeting', 'all', false],
    [-32, 'Build meeting', 'all', false],
    [-28, 'Wiring workshop', 'Electrical', false],
    [-25, 'Build meeting', 'all', false],
    [-22, 'Saturday open lab', 'all', true],
    [-18, 'Vision tuning', 'Software', false],
    [-14, 'Build meeting', 'all', false],
    [-9, 'Build meeting', 'all', false],
    [-5, 'Outreach prep', 'Outreach', false],
    [-2, 'Build meeting', 'all', false],
  ]
  sessions.forEach(([ago, name, applies, optional], i) => {
    const relevant = STUDENTS.filter(([, , division]) => applies === 'all' || division === applies)
    const attendance = {}
    relevant.forEach(([id], k) => {
      const mark = markFor(k, i)
      if (optional && mark !== 'present' && mark !== 'late') return // blank = excused on an optional meeting
      attendance[`demo-${id}`] = mark
    })
    put(`teams/${TEAM}/sessions/demo-s${i}`, {
      date: day(ago),
      name,
      targetDivision: applies,
      notes: '',
      optional,
      nameFromTasks: false,
      nameEn: '',
      tasksDone: i === 7 ? [{ id: 'demo-t3', title: 'Finish bumper CAD' }, { id: 'demo-t5', title: 'Print spare mounts' }] : [],
      order: 1000 + i,
      attendanceMigrated: true,
      attendance,
    })
  })

  put(`teams/${TEAM}/settings/tasks`, { statuses: STATUSES })

  const task = (n, t) => put(`teams/${TEAM}/tasks/demo-t${n}`, {
    description: '',
    priority: 'normal',
    assigneeId: '',
    division: '',
    startDate: '',
    dueDate: '',
    blockedBy: [],
    checklist: [],
    repeat: '',
    blockedReason: '',
    partIds: [],
    systemId: '',
    links: [],
    project: '',
    comments: [],
    createdAt: at(-12),
    updatedAt: at(-1),
    updatedBy: 'demo',
    ...t,
  })
  task(1, { title: 'Swerve calibration code', priority: 'high', assigneeId: 'demo-maya', division: 'Software', dueDate: day(1), statusId: 'todo', description: 'Tune the module offsets so the wheels point straight on boot.' })
  task(2, { title: 'Design intake roller', priority: 'high', assigneeId: 'demo-alex', division: 'Mechanical', startDate: day(-3), dueDate: day(3), statusId: 'doing', project: 'Intake v2', description: 'Two-roller design that fits the frame perimeter.', links: [{ id: 'l1', url: 'https://cad.onshape.com/documents/demo', label: 'Onshape document' }], checklist: [{ id: 'c1', text: 'Sketch the profile', done: true }, { id: 'c2', text: 'Pick the roller material', done: false }, { id: 'c3', text: 'Check clearance with the frame', done: false }], comments: [{ id: 'm1', authorName: 'Alex Rivera', text: 'First draft is in the document.', at: at(-1) }] })
  task(3, { title: 'Finish bumper CAD', assigneeId: 'demo-hana', division: 'Mechanical', startDate: day(-9), dueDate: day(-4), statusId: 'done', completedAt: at(-4) })
  task(4, { title: 'Autonomous: 3 piece routine', priority: 'high', assigneeId: 'demo-ethan', division: 'Software', startDate: day(2), dueDate: day(8), statusId: 'blocked', blockedReason: 'Waiting for the new gyro', blockedBy: ['demo-t1'], project: 'Autonomous' })
  task(5, { title: 'Print spare mounts', assigneeId: 'demo-priya', division: 'Mechanical', startDate: day(-6), dueDate: day(-2), statusId: 'done', completedAt: at(-2) })
  task(6, { title: 'Wire the battery board', assigneeId: 'demo-noah', division: 'Electrical', startDate: day(0), dueDate: day(5), statusId: 'doing', checklist: [{ id: 'c1', text: 'Crimp the connectors', done: true }, { id: 'c2', text: 'Label the fuses', done: false }], doneRequested: false })
  task(7, { title: 'Scouting form for the district', assigneeId: 'demo-maya', division: 'Software', startDate: day(-4), dueDate: day(-1), statusId: 'doing', doneRequested: true, checklist: [{ id: 'c1', text: 'Fields agreed', done: true }, { id: 'c2', text: 'Test on a phone', done: true }] })
  task(8, { title: 'Outreach: school demo slides', assigneeId: 'demo-sofia', division: 'Outreach', startDate: day(3), dueDate: day(10), statusId: 'todo' })
  task(9, { title: 'Drive team practice schedule', assigneeId: 'demo-zoe', division: 'Electrical', dueDate: day(6), statusId: 'todo' })
  task(10, { title: 'Order 10 AWG wire', assigneeId: 'demo-noah', division: 'Electrical', startDate: day(-8), dueDate: day(-5), statusId: 'done', completedAt: at(-5) })
  task(11, { title: 'Mount the vision camera', assigneeId: 'demo-liam', division: 'Software', startDate: day(1), dueDate: day(4), statusId: 'todo', blockedBy: ['demo-t2'] })
  task(12, { title: 'Chassis machining', assigneeId: 'demo-jonah', division: 'Mechanical', startDate: day(5), dueDate: day(12), statusId: 'todo' })

  put(`teams/${TEAM}/taskRequests/demo-r1`, {
    title: 'Label the battery carts',
    description: 'So we stop mixing up the charged ones.',
    division: 'Electrical',
    requestedBy: 'demo-zoe',
    requestedByName: 'Zoe Kim',
    status: 'pending',
    createdAt: at(-1),
  })

  ;['CAD basics', 'Wiring safety', 'Git for the team'].forEach((name, i) =>
    put(`teams/${TEAM}/trainings/demo-tr${i}`, { name, category: 'general', completedStudentIds: ids.slice(0, 5 + i * 2), parentTrainingId: '', order: i, targetDate: null, targetCount: null })
  )
  put(`teams/${TEAM}/events/demo-e1`, { name: 'District competition', date: day(21) })
  put(`teams/${TEAM}/events/demo-e2`, { name: 'Build season kickoff', date: day(-30) })
  put(`teams/${TEAM}/settings/community`, { hoursTarget: 20, types: ['Outreach event', 'Mentoring', 'Demo day'] })
  ;['alex', 'maya', 'sofia', 'omar'].forEach((id, i) =>
    put(`teams/${TEAM}/communityLogs/demo-c${i}`, { studentId: `demo-${id}`, type: 'Outreach event', hours: 2 + i, date: day(-3 - i), notes: '' })
  )
  return docs
}

async function findAdmin() {
  const res = await fetch(`${BASE}/users?pageSize=10`, { headers: OWNER })
  const users = ((await res.json()).documents || []).map((d) => d.name.split('/').pop())
  if (users.length === 0) throw new Error('No user found in the emulator - sign in to the dev app once (or run npm run emulators:copy-live) first.')
  const uid = users[0]
  const memberships = ((await (await fetch(`${BASE}/users/${uid}/memberships`, { headers: OWNER })).json()).documents || []).map((d) => d.name.split('/').pop())
  return { uid, memberships }
}

async function main() {
  if (!(await emulatorIsUp())) {
    console.error(`The emulator is not running on ${EMULATOR_HOST}. Start it first with: npm run emulators`)
    process.exit(1)
  }
  const remove = process.argv.includes('--remove')
  const { uid, memberships } = await findAdmin()
  const docs = build()

  if (remove) {
    for (const d of docs) await emulatorDelete(d.path)
    // Things made while using the demo team (deleted items, problem reports) and the student sign-ins for it.
    for (const collection of ['trash', 'errors', 'tasks', 'students', 'sessions', 'taskRequests', 'communityLogs']) {
      for (const path of await listPaths(`teams/${TEAM}/${collection}`)) await emulatorDelete(path)
    }
    for (const path of await listPaths('studentAccess', (fields) => fields.teamId?.stringValue === TEAM)) await emulatorDelete(path)
    await emulatorDelete(`users/${uid}/memberships/${TEAM}`)
    const back = memberships.find((m) => m !== TEAM)
    if (back) await emulatorWrite(`users/${uid}`, { ...(await currentUser(uid)), activeTeamId: back })
    console.log(`Removed the demo team. Active team is ${back || '(none)'} again.`)
    return
  }

  for (let i = 0; i < docs.length; i += 10) {
    await Promise.all(docs.slice(i, i + 10).map((d) => emulatorWrite(d.path, d.data)))
  }
  await emulatorWrite(`users/${uid}/memberships/${TEAM}`, { code: 'demo-admin-code' })
  await emulatorWrite(`users/${uid}`, { ...(await currentUser(uid)), activeTeamId: TEAM })
  console.log(`Created the demo team ${TEAM} (${docs.length} documents) and made it active. Student sign-in: team ${TEAM}, code ${DEMO_STUDENT_CODE}.`)
}

// The document paths in a collection (optionally only those whose fields pass `keep`).
async function listPaths(collectionPath, keep = () => true) {
  const res = await fetch(`${BASE}/${collectionPath}?pageSize=300`, { headers: OWNER })
  return ((await res.json()).documents || []).filter((d) => keep(d.fields || {})).map((d) => d.name.split('/documents/')[1])
}

// The user doc as plain values (it only has email and activeTeamId).
async function currentUser(uid) {
  const fields = (await (await fetch(`${BASE}/users/${uid}`, { headers: OWNER })).json()).fields || {}
  return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, Object.values(v)[0]]))
}

main().catch((err) => {
  console.error(`Failed: ${err.message}`)
  process.exit(1)
})
