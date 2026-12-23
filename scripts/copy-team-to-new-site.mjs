// Copies team 3211 from the old site (attendx-2be8d) to the team's own new
// site (attendx-3211), then reads the new site back and compares every record.
//
//   The OLD site is only read. Its database is only ever handed to readTeam()
//   in scripts/lib/team-copy-source.mjs, which imports no write function.
//   (Firebase does record the sign-in itself as your latest login.)
//
// Before running: create an account on the new site. Passwords are not shown or saved.
//
//   node scripts/copy-team-to-new-site.mjs --dry            reads and counts the old site, writes nothing
//   node scripts/copy-team-to-new-site.mjs                  copies, then compares
//   node scripts/copy-team-to-new-site.mjs --remove-extras  also deletes, on the NEW site, records that
//                                                           are no longer on the old one (asks first)

import readline from 'node:readline'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { deleteApp, getApps, initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'
import { readTeam } from './lib/team-copy-source.mjs'
import { compareTeams, findReferences, joinNewTeam, openTeam, removeExtras, writeTeam } from './lib/team-copy.mjs'

const TEAM = '3211'
const OLD_PROJECT = 'attendx-2be8d'
const NEW_PROJECT = 'attendx-3211'
const FREE_WRITES_PER_DAY = 20000

const dry = process.argv.includes('--dry')
const removing = process.argv.includes('--remove-extras')
// Used by the test only: both sites are then throwaway databases on this computer.
const localTest = process.argv.includes('--local-test')

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: localTest || !!process.stdin.isTTY })
let hiding = ''
const show = rl._writeToOutput?.bind(rl)
rl._writeToOutput = (text) => {
  if (!hiding) return show?.(text)
  if (text.startsWith(hiding)) process.stdout.write(hiding)
  else if (/[\r\n]/.test(text)) process.stdout.write('\n')
}
function ask(question, hidden = false) {
  return new Promise((resolve) => {
    hiding = hidden ? question : ''
    rl.question(question, (answer) => {
      hiding = ''
      resolve(hidden ? answer : answer.trim())
    })
  })
}

function connect(name, envFile, projectId, ports) {
  let config = { apiKey: 'local-test', projectId: ports.project }
  if (!localTest) {
    const env = Object.fromEntries(
      readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', envFile), 'utf8')
        .split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && l.includes('='))
        .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()])
    )
    if (env.VITE_FIREBASE_PROJECT_ID !== projectId) throw new Error(`${envFile} should point to ${projectId}, but points to ${env.VITE_FIREBASE_PROJECT_ID}. Nothing was copied.`)
    config = { apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN, projectId, appId: env.VITE_FIREBASE_APP_ID }
  }
  const app = initializeApp(config, name)
  const auth = getAuth(app)
  const db = getFirestore(app)
  if (localTest) {
    connectAuthEmulator(auth, `http://127.0.0.1:${ports.auth}`, { disableWarnings: true })
    connectFirestoreEmulator(db, '127.0.0.1', ports.firestore)
  }
  return { auth, db }
}

async function signIn(auth, where, email, password) {
  try {
    return (await signInWithEmailAndPassword(auth, email, password)).user
  } catch (err) {
    if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(err.code || '')) throw new Error(`Could not sign in to the ${where} site: wrong email or password, or no account there.`, { cause: err })
    throw err
  }
}

const list = (paths) => paths.slice(0, 10).map((p) => `    ${p}`).join('\n') + (paths.length > 10 ? `\n    …and ${paths.length - 10} more` : '')

async function main() {
  if (!localTest && (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST)) throw new Error('An emulator address is set in this terminal. Open a new terminal and try again.')
  const old = connect('old', '.env.local', OLD_PROJECT, { project: 'demo-copy-old', auth: 9191, firestore: 8181 })
  const fresh = connect('new', '.env.team', NEW_PROJECT, { project: 'demo-copy-new', auth: 9192, firestore: 8182 })

  const email = await ask('OLD site - admin email: ')
  const password = await ask('OLD site - password (not shown): ', true)
  await signIn(old.auth, 'old', email, password)
  let newUser = null
  if (!dry) {
    const newEmail = (await ask(`NEW site - email [${email}]: `)) || email
    const newPassword = (await ask('NEW site - password (not shown, Enter = same as the old site): ', true)) || password
    newUser = await signIn(fresh.auth, 'new', newEmail, newPassword)
  }

  console.log(`\nReading team ${TEAM} from the old site (read only)...`)
  const from = await readTeam(old.db, TEAM, (name, n) => console.log(`  ${name}: ${n}`)).catch((err) => {
    if (err.code === 'permission-denied') throw new Error(`This account is not an admin of team ${TEAM} on the old site. Nothing was copied.`, { cause: err })
    throw err
  })
  await signOut(old.auth)
  if (!from) throw new Error(`Team ${TEAM} was not found on the old site. Nothing was copied.`)
  if (from.counts['sessions/attendance']) console.log(`  attendance of old meetings: ${from.counts['sessions/attendance']}`)
  console.log(`Total: ${from.docs.size} records.`)
  const refs = findReferences(from.docs)
  if (refs.length) throw new Error(`Some records link to the old site's database, which this program can't move:\n${list(refs)}\nNothing was copied.`)
  if (dry) return console.log('\nThis was only a check. Nothing was written anywhere.')

  const status = await joinNewTeam(fresh.db, newUser, TEAM, from.docs.get(`teams/${TEAM}`))
  let to = await readTeam(fresh.db, TEAM)
  let diff = compareTeams(from.docs, to.docs)
  const todo = [...diff.missing, ...diff.different]
  if (todo.length > FREE_WRITES_PER_DAY * 0.9) throw new Error(`${todo.length} records need writing, too close to the free limit of ${FREE_WRITES_PER_DAY} a day. Nothing more was copied.`)
  if (status !== 'created' && to.docs.size > 1) {
    console.log(`\nThe new site already has ${to.docs.size} records for team ${TEAM}. ${diff.missing.length} are missing there and ${diff.different.length} are different.`)
    if (diff.different.length && (await ask(`The ${diff.different.length} different ones will be REPLACED by the old site's version. Type ${TEAM} to continue: `)) !== TEAM) return console.log('Stopped. Nothing was changed.')
  }
  if (todo.length) {
    console.log(`\nWriting ${todo.length} records to the new site...`)
    await writeTeam(fresh.db, from.docs, todo, (done, all) => console.log(`  ${done} of ${all}`))
  }
  if (diff.extra.length) {
    console.log(`\n${diff.extra.length} records are only on the new site:\n${list(diff.extra)}`)
    if (!removing) console.log('They were left alone.')
    else if ((await ask(`Delete these ${diff.extra.length} from the NEW site for good? Type DELETE: `)) === 'DELETE') await removeExtras(fresh.db, diff.extra)
    else console.log('They were left alone.')
  }
  await openTeam(fresh.db, newUser, TEAM)

  console.log('\nReading the new site back and comparing every record...')
  to = await readTeam(fresh.db, TEAM)
  diff = compareTeams(from.docs, to.docs)
  await signOut(fresh.auth)
  console.log(`Old site: ${from.docs.size} records. New site: ${to.docs.size} records.`)
  if (diff.missing.length || diff.different.length) throw new Error(`NOT identical. Missing: ${diff.missing.length}, different: ${diff.different.length}.\n${list([...diff.missing, ...diff.different])}\nIt is safe to run this again.`)
  console.log(diff.extra.length ? `Everything from the old site was copied. The new site has ${diff.extra.length} more of its own.` : 'Identical: every record was copied.')
  console.log('Nothing was written to the old site.')
}

async function finish(code) {
  process.exitCode = code
  rl.close()
  // Close the connections first: exiting in the middle of that crashes on Windows.
  setTimeout(() => process.exit(code), 5000).unref()
  await Promise.all(getApps().map((app) => deleteApp(app).catch(() => {})))
}

main().then(
  () => finish(0),
  (err) => {
    console.error(`\nStopped: ${err.message}${err.code ? ` (${err.code})` : ''}`)
    return finish(1)
  }
)
