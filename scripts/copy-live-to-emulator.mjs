// Copies your team's CURRENT data from the live site into the local emulator,
// so the dev server shows what the real site shows.
//
//   READ-ONLY on the live site: it signs in as you and only reads (getDoc /
//   getDocs below - no write function is imported). Everything is written to
//   the emulator on this machine through scripts/lib/firestore-rest.mjs, which
//   can only reach 127.0.0.1. The one trace on the live side is the sign-in
//   itself, which Firebase Auth records as your latest login.
//
// It REPLACES everything currently in the emulator (so any test entries made
// there are gone). The system change log is skipped unless you add --with-log;
// it is the largest collection and not needed to try things out.
//
// Usage (start the emulator first: npm run emulators):
//   node scripts/copy-live-to-emulator.mjs            asks for your admin email, password and team
//   node scripts/copy-live-to-emulator.mjs --dry      reads and counts, writes nothing
//   node scripts/copy-live-to-emulator.mjs --with-log also copies the change log

import readline from 'node:readline'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { initializeApp } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { collection, doc, getDoc, getDocs, getFirestore } from 'firebase/firestore'
import { EMULATOR_HOST, emulatorIsUp, emulatorWipe, emulatorWrite } from './lib/firestore-rest.mjs'

const dry = process.argv.includes('--dry')
const withLog = process.argv.includes('--with-log')

// The collections under teams/{teamId} that the app uses.
const TEAM_COLLECTIONS = ['students', 'sessions', 'trainings', 'events', 'products', 'purchases', 'systems', 'tasks', 'taskRequests', 'orderRequests', 'loans', 'communityLogs', 'settings']
if (withLog) TEAM_COLLECTIONS.push('log')

function loadEnvLocal() {
  const text = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '.env.local'), 'utf8')
  const env = {}
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq !== -1) env[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim()
  }
  return env
}

function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    if (hidden) {
      // Show the question, then nothing while the password is typed.
      rl._writeToOutput = (text) => {
        if (text.startsWith(question)) process.stdout.write(question)
        else if (/[\r\n]/.test(text)) process.stdout.write('\n')
      }
    }
    rl.question(question, (answer) => {
      rl.close()
      resolve(answer.trim())
    })
  })
}

async function main() {
  // With this set, the Firebase client would send its "live" reads to the emulator instead.
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    console.error('FIRESTORE_EMULATOR_HOST is set, so there is no way to read the live site. Unset it and try again.')
    process.exit(1)
  }
  if (!(await emulatorIsUp())) {
    console.error(`The emulator is not running on ${EMULATOR_HOST}. Start it first with: npm run emulators`)
    process.exit(1)
  }

  const env = loadEnvLocal()
  const app = initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  })
  const auth = getAuth(app)
  const live = getFirestore(app) // the LIVE site - only ever read from below

  const email = await ask('Admin email: ')
  const password = await ask('Password (not shown): ', true)
  const { user } = await signInWithEmailAndPassword(auth, email, password)
  console.log('Signed in. Reading from the live site (read-only)…')

  // What the app needs to sign this admin in and open the team.
  const userSnap = await getDoc(doc(live, 'users', user.uid))
  const profile = userSnap.exists() ? userSnap.data() : {}
  const membershipsSnap = await getDocs(collection(live, 'users', user.uid, 'memberships'))
  const memberships = membershipsSnap.docs.map((d) => d.id)
  console.log(`Your teams: ${memberships.join(', ') || '(none)'}`)

  const fallback = profile.activeTeamId || memberships[0] || ''
  const teamId = (await ask(`Team to copy [${fallback}]: `)) || fallback
  if (!memberships.includes(teamId)) {
    console.error(`You are not a member of team "${teamId}". Nothing was copied.`)
    await signOut(auth)
    process.exit(1)
  }

  const docs = [] // { path, data }
  docs.push({ path: `users/${user.uid}`, data: profile })
  for (const d of membershipsSnap.docs) docs.push({ path: `users/${user.uid}/memberships/${d.id}`, data: d.data() })

  const teamSnap = await getDoc(doc(live, 'teams', teamId))
  if (!teamSnap.exists()) {
    console.error(`Team "${teamId}" was not found.`)
    await signOut(auth)
    process.exit(1)
  }
  docs.push({ path: `teams/${teamId}`, data: teamSnap.data() })

  for (const name of TEAM_COLLECTIONS) {
    const snap = await getDocs(collection(live, 'teams', teamId, name))
    for (const d of snap.docs) {
      docs.push({ path: `teams/${teamId}/${name}/${d.id}`, data: d.data() })
      // Meetings made before attendance moved onto the meeting keep it in a subcollection.
      if (name === 'sessions' && !d.data().attendanceMigrated) {
        const att = await getDocs(collection(live, 'teams', teamId, 'sessions', d.id, 'attendance'))
        for (const a of att.docs) docs.push({ path: `teams/${teamId}/sessions/${d.id}/attendance/${a.id}`, data: a.data() })
      }
    }
    console.log(`  ${name}: ${snap.size}`)
  }
  await signOut(auth)

  console.log(`Read ${docs.length} documents from the live site.`)
  if (dry) {
    console.log('Dry run - nothing was written.')
    process.exit(0)
  }

  console.log(`Clearing the emulator and writing to it (${EMULATOR_HOST})…`)
  await emulatorWipe()
  let done = 0
  for (let i = 0; i < docs.length; i += 10) {
    await Promise.all(docs.slice(i, i + 10).map((d) => emulatorWrite(d.path, d.data)))
    done += Math.min(10, docs.length - i)
  }
  console.log(`Done: ${done} documents are now in the emulator. Nothing was written to the live site.`)
  process.exit(0)
}

main().catch((err) => {
  console.error(`Failed: ${err.code || ''} ${err.message}`)
  process.exit(1)
})
