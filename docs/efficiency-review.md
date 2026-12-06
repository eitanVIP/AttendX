# AttendX efficiency and organisation review

Reviewed on 2026-12-06 against `dev` at `77f12a7`. This is a report only: no code was changed.

How it was measured:
- `npm run build`, plus a second build with source maps (into a scratch folder) to see what each chunk contains.
- `npm run lint` (oxlint with the React Compiler rules).
- Reading `src/lib/actions.js`, `src/lib/firestore-hooks.js`, `src/context/AuthContext.jsx`, `src/pages/Settings.jsx`, `src/pages/Orders.jsx`, `src/pages/Competition.jsx` and `src/App.jsx`, and grepping how pages use the hooks and write helpers.

Effort: **S** is under an hour, **M** is half a day to a day, **L** is several days. Gains are estimates unless they say "measured".

## What was done (2026-12-06)

Everything below was carried out on `dev` the same day, except where a row says otherwise. `npm run lint` now reports **no warnings** (there were 15), `npm test` passes 385 tests (7 new, in `src/lib/actions.trash.test.js`), and `npm run build` no longer warns about chunk size.

**Bundle, measured with `npm run build`:**

| File | Before | After |
|---|---|---|
| App code that loads at startup (`index-*.js`) | 978 kB (296 kB gzip), with Firebase and React inside | **39 kB (13 kB gzip)** |
| Firebase (its own file, cached between deploys) | in the entry chunk | 630 kB (185 kB gzip) |
| React and the router (their own file) | in the entry chunk | 258 kB (82 kB gzip) |
| Hebrew dictionary | loaded at startup for everyone | 92 kB (30 kB gzip), only when Hebrew is chosen |
| Settings page | 62 kB | 24 kB, plus a file per tab loaded when the tab is opened |

**Status of each item:**

| # | Item | Status |
|---|---|---|
| 1 | Vendor chunks | Done (`vite.config.js`) |
| 2 | Entry chunk | Done: the startup files import from `lib/actions/team.js`, `lib/calc/constants.js`, `lib/calc/dates.js` and the new `lib/taskData.js` |
| 3 | Batched deletes and restores | Done: `trashAndDelete`, `trashAndDeleteMany`, `restoreManyFromTrash` (`lib/actions/trash.js`) and `deleteMatches` (`lib/actions/matches.js`); `saveToTrash` reads from the device cache first. **Not wired into `Competition.jsx`**, because that file has another session's uncommitted bulk delete: switch its `Promise.all(list.map(deleteMatch))` to `deleteMatches(team.id, list, scopeName)` and its undo to `restoreManyFromTrash(team.id, entries)` |
| 4 | Settings tabs | Done, as "mount on first visit, then keep": unsaved edits still survive switching tabs |
| 5 | System Log limit | Done: newest 200 entries, with a "Show older entries" button. Purchases are left whole (budget totals need the season) |
| 6 | `useDocument` | Done. All hooks now share one listener per collection or document (see item 9) |
| 7 | Shared helpers | Done: `purgeOlderThan` and `isoDaysAgo`, `cloneableTeamFields`, `newestBy`, and `select` functions for the collection hooks. The `86400000` cutoff pattern was in 3 places, not 12 (the others are date maths). A `useSaveAction` hook was not added: each Settings section's save flow differs enough that it would not remove much |
| 8 | Split `actions.js` | Done: 17 modules under `lib/actions/`; `lib/actions.js` is the barrel |
| 9 | One sessions listener | Done differently: `firestore-hooks.js` now keeps one shared listener per collection or document for the whole app (`useSyncExternalStore`), kept open 10 seconds after its last user, so pages need no changes |
| 10 | Split Settings | Done: `src/pages/settings/` (one file per section, `ProductsTab`, `ScheduleTab`, `AccountTab`) |
| 11 | Split `calc.js` | Done: 10 modules under `lib/calc/`; `lib/calc.js` is the barrel |
| 12 | Orders | Done: the calculations moved to `lib/orderPlanning.js` (`useOrderPlan`), and the export panel to `components/OrderExportPanel.jsx`. The to-buy lines are needed by the page itself (the supplier notes and the "add everything from" buttons), so they are worked out once per data change rather than only when the panel is open |
| 13 | Hebrew on demand | Done: `main.jsx` loads the saved language before the first render, and the language toggle loads it before switching |
| 14 | Attendance dual-write | Done: marks no longer write the old subcollection documents. The migration of sessions still without `attendanceMigrated` is kept |
| 15 | React Compiler | **Turned back off.** It was deployed on 6 Dec 2026 and crashed the Certifications page with real data: it turned `editForm?.scopeDivision` into a memo dependency read as `editForm.scopeDivision`, which throws while `editForm` is null. `a?.b` is used throughout the app, so it stays off. Revisit only with a newer compiler and a test pass over every page with real data |
| 16 | Small items | Done: the `TaskRequests` purity warning, and the three contexts split into `XContext.jsx` (the hook) and `XProvider.jsx` (the component). **Not done:** lazy `MatchPanel` and `TbaImportPanel` (in `Competition.jsx`, see item 3), and moving the hooks into `src/hooks/` (it would touch `Competition.jsx` too). Do both after that work is committed |

The rest of this file is the original review, unchanged.

## Where things stand

- **Routes:** all 27 pages are already lazy-loaded in `App.jsx`. That part is in good shape.
- **The entry chunk is the problem.** `dist/assets/index-*.js` is **978 kB (296 kB gzip)** (measured), which is over Vite's 500 kB warning. By source size it is mostly:

  | In the entry chunk | Source size |
  |---|---|
  | `@firebase/firestore` | 1216 kB |
  | `react-dom` | 620 kB |
  | `@firebase/auth` | 452 kB |
  | `react-router` | 367 kB |
  | `re2js` (a Firestore 12 dependency) | 246 kB |
  | **App code from `src/lib/`** | **225 kB**: `actions.js` 72, `calc.js` 68, `tasks.js` 31, `matches.js` 16, `googleCalendar.js` 11, `formula.js` 9 |

  Almost none of that `src/lib` code is needed on first paint. It is in the entry chunk only because three always-loaded files import from large modules:
  - `AuthContext.jsx` imports five team functions from `actions.js`, which pulls in `calc`, `tasks`, `matches`, `googleCalendar`, `trash` and `offlineWrites`.
  - `StudentAuthContext.jsx` imports one constant, `DEFAULT_STREAK_RESET_DAYS`, from `calc.js`.
  - `StudentLayout.jsx` imports `todayISO` from `calc.js` and `dueSoon` and `useTaskData` from `tasks.js`.
- **The Hebrew dictionary is in a startup chunk too.** `src/locales/he/*.js` (77 kB of source) sits in the oddly named `jsx-runtime-*.js` chunk (101 kB, 34 kB gzip), which loads at startup for every user, English included.
- **Other chunks are reasonable:** Settings 62 kB, Competition 35 kB, Orders 26 kB. `SendBackPrompt-*.js` (51 kB) is really the shared task-board components used by both Tasks and MyTasks; Rolldown just named it after one of its modules.
- **Lint:**
  - 3 `set-state-in-effect` warnings in `firestore-hooks.js` (lines 251, 286 and 310), plus one each in `AuthContext.jsx:115` and `Settings.jsx:2043`.
  - 5 `preserve-manual-memoization` warnings in `Orders.jsx` (lines 392 to 442).
  - 3 `only-export-components` warnings and 1 `purity` warning (`TaskRequests.jsx:69`).
  - **The React Compiler itself is not switched on in the build.** `@vitejs/plugin-react` is used without the compiler plugin, so these warnings describe missed optimisations rather than bugs.

A correction to one assumption in the brief: **duplicate listeners on the same collection do not cost extra Firestore reads.** The web SDK shares one server watch between identical queries; for example, Dashboard's three `sessions` listeners come from `useStudents`, `useSessions` and `useAllAttendance`. The cost is client-side: each listener copies the snapshot, sorts it and re-renders separately. Item 9 covers this.

---

## Prioritised changes (quickest wins first)

### 1. Put vendor code in its own long-lived chunk: S, big gain on every deploy

- **Files:** `vite.config.js`.
- **Why:** app code (`actions.js`, `calc.js`) shares the 978 kB entry chunk with Firebase and React. Every deploy to `main` changes that file's hash, so every phone downloads the whole 296 kB gzip again, even when only one page changed. This hurts most on the weak stadium connections the offline work was built for.
- **Change:** add chunk groups in `build.rolldownOptions.output` (Rolldown's `advancedChunks.groups`, or `codeSplitting` in the Vite 8 docs the build warning links to):
  - `firebase`: `node_modules/(@firebase|firebase|re2js|idb)`
  - `react`: `node_modules/(react|react-dom|react-router|scheduler)`
- **Gain:** a typical deploy re-downloads only the small app chunk instead of about 296 kB gzip. First-load size is unchanged.
- **Check:** after the change, confirm the service worker plugin (`scripts/vite-sw-plugin.mjs`) still precaches all the chunks, and that `serviceWorkerBuild.test.js` passes.

### 2. Take `actions.js`, `calc.js` and `tasks.js` out of the entry chunk: S to M, about 60 to 70 kB minified off first load

- **Files:**
  - `src/context/AuthContext.jsx`
  - `src/context/StudentAuthContext.jsx`
  - `src/components/StudentLayout.jsx`
  - new small modules: `src/lib/constants.js` (or `src/lib/dates.js`) and `src/lib/actions/team.js`
- **Why:** the entry chunk needs 5 team functions, 1 constant and 1 date helper, but gets about 225 kB of app source.
- **Change:**
  - Move `todayISO` and the `DEFAULT_*` constants into a dependency-free module, and have `calc.js` re-export them so nothing else changes.
  - Move the team-level writes (`updateTeam`, `ensureProductSettingsMirror`, `readTeamForClone`, `writeClonedContent`, `clearTeamContent`, `commitAll`, `logChange`) into `src/lib/actions/team.js`, and have AuthContext import from that file directly.
  - `StudentLayout` only needs `dueSoon` and `useTaskData` from `tasks.js`. Either move those two into a small `lib/tasks/studentBadge.js`, or lazy-load the badge.
- **Gain:** about 225 kB of source leaves the entry chunk (roughly 60 to 70 kB minified, 20 kB gzip). It then loads with the first admin page that needs it.
- **Check:** run the same source-map measurement again after the change.

### 3. Batch bulk deletes and restores, and stop re-reading data the caller already has: S, N+1 writes become 1 batch

- **Files:** `src/lib/actions.js` (`deleteMatch`, `deleteStudent`, `deleteSession`, `deleteTask`, `restoreFromTrash`, `purgeOldTrash`, `clearErrors`, `purgeOldErrors`), `src/lib/trash.js` (`saveToTrash`), and `src/pages/Competition.jsx:181`.
- **Why:**
  - The new bulk delete (still uncommitted, in another session) runs `Promise.all(list.map((m) => deleteMatch(team.id, m)))`. Deleting N matches therefore costs:
    - N `getDoc` reads in `saveToTrash`
    - N trash writes
    - N deletes
    - N separate log entries, which flood the System Log
  - Its undo is N separate `restoreFromTrash` calls, each making 3 writes one after another.
  - `purgeOldTrash`, `clearErrors` and `purgeOldErrors` delete one document per request with `Promise.all(deleteDoc)`. `purgeOldLogEntries` already uses `commitAll` for the same job.
- **Change:**
  - Let `saveToTrash` take the document data the caller already holds (every caller passes the whole row), so the `getDoc` is skipped.
  - Add `deleteMatches(teamId, matches, label)` that writes all the trash copies, all the deletes and **one** log line through `commitAll`, inside `settleSoon` so it still works offline. Add `restoreManyFromTrash` the same way.
  - Generalise both into `trashAndDelete` and `trashAndDeleteMany` helpers so students, sessions, tasks and matches share them.
  - Route the three purge and clear helpers through `commitAll`.
- **Gain:** deleting 30 matches drops from about 120 requests (30 reads and 90 writes) to 3 batched commits and 1 log entry, with no reads. Undo is batched the same way.
- **Coordination:** the Competition bulk delete is in progress in another session, so add `deleteMatches` there or straight after it lands.

### 4. Settings: mount only the tab that is open: S, fewer listeners and less work when Settings opens

- **Files:** `src/pages/Settings.jsx`, lines 360 to 385.
- **Why:** all four tabs render at once and are hidden with the `hidden` attribute. Opening Settings on the Team tab still mounts every section on the other three tabs, which together start these listeners:
  - `useProducts` (3 times)
  - `usePurchases`
  - `useEvents` (twice)
  - `useTrainings`
  - `useErrors`
  - `useTrash`
  - `useCommunitySettings`

  Mounting the trash and errors sections also runs their purge queries.
- **Change:** render `{tab === 'products' && <ProductsTab …/>}` and the same for the other tabs.
- **Trade-off:** the `hidden` approach keeps unsaved edits when you switch tabs. If that matters, keep a tab mounted once it has been visited (a `visited` set) rather than unmounting it.
- **Gain:** opening Settings attaches 1 or 2 listeners instead of about 10. After the persistent cache has been away for 30 minutes, that also avoids re-reading the products, purchases, trash and errors collections nobody is looking at.

### 5. Limit the System Log and purchases listeners to recent documents: S, bounded reads

- **Files:** `src/lib/firestore-hooks.js` (`useLog`, `usePurchases`), `src/pages/SystemLog.jsx`.
- **Why:**
  - **System Log:** `useLog` listens to the whole `log` collection and sorts it on the client. Every write in `actions.js` adds a log document, so the log is the fastest-growing collection, and with the default 30-day retention it can hold thousands of entries.
  - **Purchases:** `usePurchases` (used by Dashboard, Orders, PurchaseLog and Settings) also reads every purchase ever made.
- **Change:**
  - **`useLog`:** `query(collection(...), orderBy('at', 'desc'), limit(200))`, with a "Show more" button that raises the limit.
  - **Purchases:** either a date window for Dashboard (current season), or leave purchases as they are. Budget totals need the whole season, so check what each page needs before limiting.
- **Gain:** opening the System Log costs at most 200 reads instead of the whole collection, and sorting moves to the server.

### 6. One `useDocument` hook for the single-document listeners: S, removes about 60 lines and 3 lint warnings

- **Files:** `src/lib/firestore-hooks.js` (`useCommunitySettings`, `useTbaKey`, `useMatchChecklists`).
- **Why:** the three hooks are copies of each other: `useState` plus `useEffect` plus `onSnapshot(doc)` with a default value. Each calls `setLoading(true)` synchronously in the effect, which is what the 3 `set-state-in-effect` warnings flag. `useCollection` repeats the same pattern for collections.
- **Change:**
  - Write `useDocument(pathOrNull, { map, fallback })` that keeps `{ forPath, data }` in state and derives `loading` as `forPath !== key`. That removes the synchronous `setLoading(true)`, which is the same trick `AuthContext` already uses with `teamCheckedFor`.
  - Rebuild the three hooks on top of it.
  - Give `useCollection` the same `forPath` treatment, which also fixes it showing the previous team's data for one frame after a team switch.
- **Gain:** about 60 fewer lines, 3 fewer warnings and one place to add error reporting later.

### 7. Smaller shared helpers for repeated code: S each

| Repeated code | Where | Helper |
|---|---|---|
| Newest-first sort `(b.x \|\| '').localeCompare(a.x \|\| '')` | 9 places (`useErrors`, `useTrash`, `useLog`, `useLoans`, pages) | `byDesc('at')` / `byAsc('date')` comparators in `lib/sort.js` |
| `new Date(Date.now() - days * 86400000).toISOString()` | 12 places | `isoDaysAgo(days)` next to `todayISO` |
| "Purge documents older than X" query plus delete | `purgeOldLogEntries`, `purgeOldTrash`, `purgeOldErrors` | `purgeOlderThan(teamId, coll, field, days)` using `commitAll` |
| The cloned team fields (13 fields copied from `source.team`) | `AuthContext.jsx`, written out twice in `cloneTeam` and `overrideTeamWithClone` | `cloneableTeamFields(sourceTeam)` next to `DEFAULT_TEAM_FIELDS`. This is the drift the file's own comment warns about. |
| `saving` / `saved` state plus a try/finally around a save | 7 copies in `Settings.jsx`, more on other pages | `useSaveAction(fn)` returning `{ run, saving, saved }` |
| Collection hook plus `useMemo(sort or normalise)` | 12 hooks in `firestore-hooks.js` | `useCollection(path, { select })` so each hook is one line |

**Gain:** mostly organisation, with fewer places for bugs. The purge helper also batches its deletes (see item 3).

### 8. Split `src/lib/actions.js` (1499 lines) into feature modules behind a barrel: M

- **Why:** one file holds the writes for about 15 areas. It is hard to navigate, merge conflicts are likely when two sessions work on different features (as is happening now), and it is the main reason item 2 is needed.
- **Layout:** the file already has `// --- Section ---` markers, which make natural seams:

  ```
  src/lib/actions/
    index.js         export * from each module below (the barrel)
    core.js          logEntry, logChange, commitAll, BATCH_LIMIT, syncDocCalendarEvent
    team.js          updateTeam, product settings mirror, categories, product types, structure, clone/clear, suppliers, attendance plans
    students.js      add/update/delete/reorder students, streaks
    trainings.js     trainings, completion cascade, calendar sync of dates
    events.js        events
    sessions.js      sessions, attendance (+ migration)
    community.js     community settings and logs
    products.js      products, order requests, imports
    purchases.js     logCart, dismiss/revert/fake purchases, pack fixes
    systems.js       systems
    loans.js         Borrowing
    tasks.js         task writes and Google Calendar task sync
    matches.js       matches, TBA import and key, checklists
    trash.js         restore, delete forever, purge
    errors.js        reported problems, log purge
  ```

- **Not breaking imports:**
  1. Create `src/lib/actions/` with the modules and an `index.js` barrel.
  2. Replace `src/lib/actions.js` with a single line, `export * from './actions/index.js'`. Then all 20 existing `import … from '../lib/actions'` lines keep working unchanged. Alternatively, delete the file: `'../lib/actions'` resolves to `actions/index.js` on its own.
  3. Keep `actions.purchases.test.js` working: it mocks `firebase/firestore` and `../firebase`, and those mocks apply to every module the barrel loads. Move it to `src/lib/actions/purchases.test.js` later if you like.
  4. Move one section per commit and run `npm test` and `npm run build` after each.
- **Rule for files that load at startup:** `AuthContext`, `StudentAuthContext` and the layouts should import from the specific module (`lib/actions/team.js`), never the barrel. Rolldown usually tree-shakes unused re-exports, but importing a module directly guarantees the rest stays out of the entry chunk. Pages can keep using the barrel.
- **Gain:** organisation, smaller merge conflicts, and the bundle win from item 2 that stays won.

### 9. Fewer duplicate `useSessions` subscriptions and recomputes per page: S to M, CPU and render gain

- **Files:** `src/pages/Dashboard.jsx`, `Sessions.jsx`, `StudentProfile.jsx`, `src/lib/firestore-hooks.js`.
- **Why:** Dashboard calls `useStudents` (which subscribes to sessions internally), then `useSessions`, then `useAllAttendance` (which calls `useSessions` again). That makes 3 listeners, 3 copies of every session, 3 sorts and 3 migration effects per snapshot. Sessions and StudentProfile do the same thing twice each. As noted above, this costs no extra Firestore reads, but each attendance tap triggers three snapshot passes and the re-renders that follow.
- **Change:**
  - Make `useStudents` accept the sessions it should use: `useStudents(team, { sessions })`.
  - Make `useAllAttendance` and `useStudentAttendance` plain `useMemo`s over a sessions array the page already has.
  - Alternatively, add a `TeamDataProvider` around `<Layout>` that owns one listener per collection, shared by every page. That is a bigger change, but it also keeps listeners alive between pages, so going back to a page renders instantly from memory.
- **Gain:** about a third of the snapshot work on Dashboard. Attendance marking feels quicker on low-end phones.

### 10. Split `src/pages/Settings.jsx` (2354 lines) into a folder: M

- **Why:** the file holds 15 independent section components, 6 helpers and the shell. They share nothing but imports.
- **Layout:**

  ```
  src/pages/settings/
    index.jsx                  the tabs shell (current Settings(), ~60 lines); App.jsx lazy-imports this
    TeamTab.jsx                team name/colour/thresholds + divisions (DivisionRow, swapNeighbours, teamToDivisionRows)
    AttendancePlansSection.jsx
    CodesSection.jsx
    products/BudgetSection.jsx, CategoriesSection.jsx, SuppliersSection.jsx,
             ProductTypesSection.jsx (+ validateFormula), CurrenciesSection.jsx
    schedule/EventsSection.jsx, CommunityHoursSection.jsx
    account/AccountSection.jsx, GoogleCalendarSection.jsx, ReportedProblemsSection.jsx,
            RecentlyDeletedSection.jsx, BackupSection.jsx, OfflineExportSection.jsx
  ```

- **Not breaking imports:** `App.jsx` changes to `lazy(() => import('./pages/settings'))`, or keep `pages/Settings.jsx` as a one-line re-export. Nothing else imports `Settings.jsx`.
- **Optional:** lazy-load each tab, which together with item 4 cuts the 62 kB chunk to about 15 kB plus the open tab. Hebrew strings stay where they are: `t()` keys are English text, so moving code does not affect `i18n.coverage.test.js`.
- **While splitting:** fix `Settings.jsx:2043`. The "sync once when settings arrive" effect can be replaced by mounting `CommunityHoursSection`'s form with `key={teamId}` once `loading` is false, and initialising its state from `settings`.

### 11. Split `src/lib/calc.js` (1464 lines, 130 exports) by domain behind the same barrel: M

- **Why:** `calc.js` mixes dates, attendance and plans, trainings and certifications, products and budget, spools, inventory (systems and loans), students and divisions, and streaks. It is the second-largest module in the entry chunk, and the two test files (`calc.orders.test.js`, `calc.people.test.js`) already split it this way.
- **Layout:** `lib/calc/{dates,attendance,trainings,products,budget,inventory,students,streaks}.js`, with `lib/calc.js` reduced to `export * from './calc/…'` so no import changes.
- **Gain:** organisation. Combined with item 2, a page only pulls the parts of `calc` it uses.

### 12. Orders.jsx (1017 lines) and the memoisation warnings: M

- **Files:** `src/pages/Orders.jsx`.
- **Why:** one component holds the main table, the Bought table, the export panel (`exportLines`, `exportSupplierOptions`, `exportSelection` and `exportStats`), spool planning and request handling. The 5 `preserve-manual-memoization` warnings come from these `useMemo`s depending on values computed in render (`productTypes`, `suppliers`, `rates`), which the compiler can't prove stable.
- **Change:**
  - Move the export panel into `components/orders/OrderExportPanel.jsx` with its own memos, so it only computes while it is open. Today `exportLines` runs `computeToBuy` twice per product on every Orders render.
  - Move spool planning into a `useSpoolPlans(products, …)` hook.
  - Read `productTypes`, `suppliers` and `rates` through `team?.x || NO_X` constants, as `useStudents` already does with `NO_PLANS`, so their identity is stable.
- **Gain:** a smaller file, and no export maths unless the panel is open.

### 13. Load the Hebrew dictionary only when Hebrew is chosen: M, about 25 kB gzip for English users

- **Files:** `src/lib/i18n.js`, `src/context/LangContext.jsx`, `src/locales/he/index.js`.
- **Why:** `i18n.js` imports `../locales/he` statically, so its 100 kB of source loads for everyone before first paint.
- **Change:**
  - Make it `await import('../locales/he')` when the saved or chosen language is `he`.
  - `LangProvider` renders the existing `Loading…` fallback until the dictionary arrives. The service worker caches the dictionary chunk, so this works offline after the first visit.
  - `t()` stays synchronous.
- **Trade-off:** if most users are Hebrew speakers, this saves little and adds a request at startup. Measure who uses which language before doing it.

### 14. Retire the attendance dual-write and the migration check: S once it is safe, saves 1 write per attendance mark

- **Files:** `src/lib/actions.js` (`setAttendance`, `setAttendanceBulk`, `clearAttendance`, `migrateSessionAttendance`), `src/lib/firestore-hooks.js` (`useSessions`).
- **Why:**
  - Every attendance mark still writes the old `sessions/{id}/attendance/{studentId}` subcollection document as well as the map field. The code marks this as a "shortcut: dual-write". That is 3 writes per tap (map, subcollection, log), and N + 2 for a bulk mark.
  - `useSessions` also scans every session for `attendanceMigrated` on every snapshot.
- **Change:**
  - Once every team's sessions are migrated, which you can confirm with a one-off query for documents missing the flag, drop the subcollection writes.
  - Then delete the migration code.
- **Gain:** a third fewer writes per attendance mark, and much less write volume on bulk marks.

### 15. Turn on the React Compiler: M, broad re-render gain

- **Files:** `vite.config.js`, `package.json` (add `babel-plugin-react-compiler` through `@rolldown/plugin-babel`, or whatever compiler option the current `@vitejs/plugin-react` supports).
- **Why:**
  - The lint already enforces the compiler's rules, but the build doesn't run it. The compiler would memoise automatically. One example is the `AuthContext` provider value: it is a new object on every render, so all 24 `useAuth()` consumers re-render whenever the provider renders.
  - It would also memoise the large Dashboard, Orders and Settings render bodies.
- **Change:** do items 6 and 12 first, because the compiler skips components that have the warnings above. Then enable the compiler for the whole app and run `npm test` and a manual pass through each page.
- **Gain:** fewer re-renders everywhere without hand-written `useMemo`. Most noticeable on phones on Dashboard and Orders.

### 16. Smaller items

- **`AuthContext` value:** if the compiler (item 15) isn't adopted, wrap the context value in `useMemo` and the actions in `useCallback`. **S.**
- **Competition:** `MatchPanel` and `TbaImportPanel` only open on demand. Lazy-load them with `React.lazy` to shrink the 35 kB Competition chunk. Leave this until the other session's uncommitted Competition work is in. **S.**
- **`TaskRequests.jsx:69`:** `Date.now()` during render (the `purity` warning). Use `useNow` from `firestore-hooks.js`, or compute it in an event. **S.**
- **`only-export-components` warnings:** move `useAuth`, `useStudentAuth` and `useLang` into their own files (for example `context/useAuth.js`) so Fast Refresh keeps state while editing. Dev experience only. **S.**
- **Folder tidy-up:** hooks currently live in `src/lib` (`useFlash.js`, `usePhone.js`, `useSyncStatus.js`, `useUndo.js`, `firestore-hooks.js`). A `src/hooks/` folder would separate React code from plain logic, which matters for item 2's rule that `lib/` modules imported at startup stay free of page code. **S**, but it touches many imports, so do it in one mechanical commit.
- **`re2js` (246 kB source in the entry chunk)** comes with `@firebase/firestore` 12 and can't be removed from the app side. Recheck it when upgrading Firebase.

---

## Suggested order

| # | Change | Effort | Main gain |
|---|---|---|---|
| 1 | Vendor chunk groups | S | Deploys stop re-downloading about 296 kB gzip |
| 2 | Keep `actions`, `calc` and `tasks` out of the entry chunk | S–M | About 20 kB gzip off first load |
| 3 | Batched bulk delete and restore, no re-read in `saveToTrash` | S | N+1 becomes 1 batch, 1 log line |
| 4 | Settings mounts only the open tab | S | About 10 listeners become 1–2 |
| 5 | Limit `useLog` (and maybe purchases) | S | Bounded reads |
| 6 | `useDocument` hook | S | −60 lines, −3 warnings |
| 7 | Shared helpers (sort, `isoDaysAgo`, purge, clone fields, save state) | S each | Less duplication |
| 8 | Split `actions.js` behind a barrel | M | Organisation, fewer conflicts |
| 9 | One sessions subscription per page | S–M | Less snapshot and render work |
| 10 | Split `Settings.jsx` into `pages/settings/` | M | Organisation, smaller chunk |
| 11 | Split `calc.js` behind a barrel | M | Organisation |
| 12 | Split `Orders.jsx`, fix memo warnings | M | Less render work |
| 13 | Load the Hebrew dictionary only when needed | M | About 25 kB gzip for English users |
| 14 | Drop the attendance dual-write | S (when safe) | A third fewer writes per mark |
| 15 | React Compiler | M | Broad re-render reduction |
| 16 | Small items | S | Various |

Items 1 to 7 are independent of each other and can each be a small PR. Item 8 is easier after item 2, and item 15 after items 6 and 12.
