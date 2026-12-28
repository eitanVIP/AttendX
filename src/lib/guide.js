// The in-app guide. Each section has topics; a topic is a heading plus any of
// `body` (paragraphs), `steps` (a numbered list) and `tips` (short extra
// notes). `keywords` only help the search box find a topic. `images` is a list of
// { src, alt, caption } shown under the text (files live in public/guide, and
// show a made-up demo team, never real students).

import { useState } from 'react'

// The guide is written in Hebrew (guide.he.js) and English (below). The choice
// is remembered per browser; Hebrew is the default.
const LANG_KEY = 'attendx.guideLang'
export function useGuideLang() {
  const [lang, setLang] = useState(() => {
    try {
      return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'he'
    } catch {
      return 'he'
    }
  })
  const choose = (next) => {
    setLang(next)
    try {
      localStorage.setItem(LANG_KEY, next)
    } catch {
      // storage unavailable - the choice just won't be remembered
    }
  }
  return [lang, choose]
}

// The words around the guide's content, per language.
export const GUIDE_TEXT = {
  en: {
    title: 'Guide',
    adminIntro: 'How AttendX works, page by page. Search, or jump to a section.',
    studentIntro: 'How to use AttendX as a student.',
    search: 'Search the guide (try: approve, optional, spool...)',
    none: (q) => `Nothing matches "${q}". Try a different word.`,
    tip: 'Tip:',
  },
  he: {
    title: 'מדריך',
    adminIntro: 'איך AttendX עובד, דף אחרי דף. חפשו, או קפצו לפרק.',
    studentIntro: 'איך משתמשים ב-AttendX כתלמיד.',
    search: 'חיפוש במדריך (למשל: אישור, מפגש רשות, גליל...)',
    none: (q) => `לא נמצא כלום עבור “${q}”. נסו מילה אחרת.`,
    tip: 'טיפ:',
  },
}

// Tokens like {pencil} in the text below are drawn as the same little symbols the
// buttons use (see components/GuideText.jsx and lib/guideIcons.js).
export const ADMIN_GUIDE = [
  {
    id: 'start',
    title: 'Getting started',
    intro: 'The first things to set up, in order, and how the site is laid out.',
    topics: [
      {
        heading: 'First-time setup',
        steps: [
          'Sign in and pick your team (or create one with your FRC number). One account can belong to several teams.',
          'Settings → Team → Divisions: add your divisions (Mechanical, Electrical, Software...) and any sub-divisions. They colour-code tasks and decide who sees which trainings.',
          'Settings → Team → Codes: set the admin code (for mentors) and the student code (for students). Students sign in with the team number and the student code.',
          'Students: add your roster and put each student in a division and a grade.',
          'Create your first attendance session, trainings and tasks. Everything else can wait.',
        ],
        tips: ['Press the language button at the top right (עברית / English) at any time. Both languages work on every page.'],
        keywords: 'setup begin new team codes divisions',
      },
      {
        heading: 'Finding your way around',
        body: [
          'The top bar has: Dashboard, Students, Attendance, Tasks, Competition, Batteries, Progress (Trainings, Certifications and Community hours), Parts (Inventory, Orders, Borrowing and Systems), Settings and Guide.',
          'Most pages are a table or a set of cards with the add button at the top. Each row ends with a few small symbols for what you can do with it - see "What the symbols mean" below.',
        ],
        keywords: 'menu navigation top bar pages tabs',
      },
      {
        heading: 'What the symbols mean',
        body: [
          'Buttons that do something to a row are small symbols instead of words, so tables stay narrow. The same symbol always means the same thing and always sits in the same place in a row. Hover a symbol (or press and hold on a phone) to see its name.',
          '{checklist} Tasks done - the tasks that were done at a meeting.',
          '{check} Accept, or mark as returned.',
          '{undo} Undo: revert a purchase, restore something deleted, or mark an item as not returned.',
          '{pencil} Edit.',
          '{download} Export - download a file (a CSV of the table).',
          '{upload} Import - upload a file.',
          '{trash} Remove: delete, decline a request, dismiss a row or remove an item from a list. It is the red one and always last.',
        ],
        tips: ['In a column heading, ↕ means you can click it to sort (▲ going up, ▼ going down). Today that works on the Students table.'],
        keywords: 'symbols icons buttons pencil trash edit delete export import check undo meaning legend',
      },
      {
        heading: 'English and Hebrew',
        body: [
          'The whole site is available in English and Hebrew, for admins and students alike. The language button is at the top right, and the choice is remembered on that device. In Hebrew the pages are read right to left and tables flip: the name column is on the right and the row symbols are on the left.',
          'Names you typed in Hebrew (trainings, certifications, meetings, tasks) stay as you typed them. To show something in English as well, fill in the optional "English name" (or "English title") box in its form. In English mode the English version is shown when there is one; in Hebrew mode you always see the original.',
          'Divisions, sub-divisions and school grades translate by themselves: Mechanics, Control, Lead team, Strategy, Community and Outreach; the grades ט-יב show as 9-12. Student names and community types have no English version - they show as typed.',
        ],
        keywords: 'language hebrew english translate rtl names switch',
      },
      {
        heading: 'Admins and students',
        body: [
          'Admins (mentors) see every page in the top bar. Students sign in with the student code and see only their own pages: Community Hours, Request Order, My Systems, Tasks, My Profile, Streaks and the student guide.',
          'Students pick their name after signing in. There are no personal passwords, so treat the student code like a shared key. If a student reloads the page they have to sign in again.',
        ],
        keywords: 'login sign in student code admin code permissions',
      },
      {
        heading: 'Task leads',
        body: ['A task lead is a student you trust to run tasks. On Students, press {pencil} on the student and tick "Task lead". Leads can create, edit, assign and move any task, approve finish requests and decide task requests - from their own Tasks page.'],
        keywords: 'lead permissions approve',
      },
    ],
  },
  {
    id: 'students',
    title: 'Students',
    intro: 'Your roster and each student\'s profile.',
    topics: [
      {
        heading: 'Adding and editing students',
        steps: [
          'Open Students and press "+ Add student".',
          'Enter the name, divisions and sub-divisions, grade, status and attendance plan.',
          'To change someone later press {pencil} on their row. The table shows name, division, sub-division, grade, plan and status.',
        ],
        tips: ['A student\'s profile (click their name) shows attendance, trainings, certifications, community hours and streaks in one place.'],
        keywords: 'roster add edit profile',
      },
      {
        heading: 'Sorting the list',
        body: [
          'Click a heading - Name, Division, Grade, Plan or Status - to sort by it. The first click sorts going up (▲), the second goes the other way (▼), and the third puts the list back to its normal order. Only one column is sorted at a time, and the choice is not saved when you leave the page.',
          'Grade runs 9 to 12 going up, so click it twice to put the 12th graders first. Status puts active students first going up. Plan goes Plan A, Plan B. Students with no grade or no plan always stay at the bottom.',
          'Students who tie (for example the same grade) are put in name order.',
        ],
        images: [{ src: 'guide/students.jpg', alt: 'The Students table sorted by grade', caption: 'Students sorted by grade, highest first (▼). At the end of a row: {pencil} {trash}.' }],
        keywords: 'sort order grade plan status name arrows column heading',
      },
      {
        heading: 'Active and inactive',
        body: [
          'Mark a student inactive by hand when they leave or pause. Inactive students are dimmed but still keep their records, and you can still fill in their attendance.',
          'If you set a minimum attendance percentage in Settings, a student who falls under it becomes "auto inactive". They become active again when their attendance recovers.',
        ],
        keywords: 'inactive auto inactive minimum attendance left team',
      },
      {
        heading: 'Deleting a student and getting them back',
        body: [
          'Press {trash} on the student and confirm. They leave the roster, and their old checkmarks no longer count towards training progress, so numbers stay correct.',
          'A bar appears at the bottom for a few seconds: press Undo to put them straight back. After that, Settings → Account & data → Recently deleted keeps them for 30 days, and {undo} restores them exactly as they were.',
        ],
        keywords: 'remove delete left undo restore recover',
      },
    ],
  },
  {
    id: 'attendance',
    title: 'Attendance',
    intro: 'Meetings, statuses, tasks done and how percentages are worked out.',
    topics: [
      {
        heading: 'Creating a meeting and marking attendance',
        steps: [
          'Attendance → "+ New session". Pick the date, who it "Applies to" (Everyone or one division) and write a short description.',
          'Save. The meeting appears under its division (or "General") with a column per student.',
          'Set each student to Present, Late, Absent or Excused. Percentages update immediately.',
        ],
        tips: [
          'Meetings are listed by date inside each group - there are no move arrows. Use {pencil} to change a meeting, {checklist} to record the tasks done and {trash} to delete it.',
          'The list is split by division. Use the chips at the top to look at one division only.',
        ],
        keywords: 'meeting session present late absent excused mark create',
      },
      {
        heading: 'How a meeting is named',
        body: [
          'A meeting is shown as "who it is for: what it was". For Everyone it starts with "General:", for one division with that division\'s name, for example "Mechanics:". So you can see who a meeting was aimed at without opening it.',
          'What comes after the colon is either the Description you typed or, if you tick "Name it after the main tasks done", the main tasks you tagged. The line "Shown as" in the form previews the final title.',
          'Fill in "English description (optional)" to show a different title in English mode.',
        ],
        keywords: 'name title general division description main tasks shown as audience',
      },
      {
        heading: 'Recording the tasks done at a meeting',
        steps: [
          'In the meeting form (or later with {checklist} on the meeting\'s row) use the "Tasks done" box: search your tasks and tap the ones that were worked on.',
          'If the task does not exist yet, type its title and add it as a new one. It is created when you save the meeting (in the first status, in the meeting\'s division), so cancelling leaves nothing behind.',
          'Save. The meeting row shows how many tasks were done, and they appear in the student profiles that were at the meeting.',
        ],
        tips: ['Tagging a task only notes it on the meeting. It never moves the task or changes its status - that stays on the Tasks tab.'],
        images: [{ src: 'guide/session-form.jpg', alt: 'The meeting form', caption: 'The meeting form: the tasks done, the "Shown as" preview and the optional-meeting box.' }],
        keywords: 'tasks done tag meeting record create new task checklist icon',
      },
      {
        heading: 'Two meetings on the same day',
        body: ['If you save a new meeting - or change a meeting\'s date - onto a day that already has a meeting, the site asks first and names the meeting that is already there. Press OK if it is right (for example a General and a Mechanics meeting on the same day), or Cancel to go back and fix the date.'],
        keywords: 'duplicate same date day warning twice',
      },
      {
        heading: 'Optional meetings',
        body: [
          'Some meetings are optional. Press {pencil} on the meeting and tick "Optional meeting". The row turns purple with an "Optional" badge.',
          'Everyone counts as excused automatically, so staying home never hurts. Mark a student Present (or Late) only if they came: that counts as +1 and raises their percentage.',
        ],
        images: [{ src: 'guide/attendance.jpg', alt: 'Attendance table with an optional meeting', caption: 'The purple row is an optional meeting: blank cells show as Excused. The symbols at the end of a row: {checklist} {pencil} {trash}.' }],
        keywords: 'optional voluntary excused bonus',
      },
      {
        heading: 'Taking attendance on a phone',
        body: [
          'On a phone each meeting is a card. Tap the card to open it, then tap Present, Late, Absent or Excused next to each name. Tapping the status a student already has clears it.',
          'Faster: press "Mark N not marked as present" at the top of the open card. It marks everyone active who is still blank as present - then fix the exceptions one by one. It is left out on optional meetings, where blank already means excused.',
          'Use the search box to find a name and "Not marked only" to see who is left.',
        ],
        keywords: 'phone mobile card everyone present mark all quick fast',
      },
      {
        heading: 'How the percentage works',
        body: ['Percentage = (present + late) ÷ (present + late + absent). Excused and unmarked cells are ignored. Nothing is stored: it is recalculated from the records every time.'],
        keywords: 'percent calculation formula',
      },
      {
        heading: 'Attendance plans and skipped weeks',
        body: [
          'In Settings → Team → Attendance plans you can define plans such as "3 meetings a week" and "1 a week". Each student is judged per week against their own plan, and the app flags students who miss their plan several weeks in a row.',
          'Skipped weeks (holidays, off weeks) are left out of attendance entirely. "Week starts on" sets which day a week begins.',
        ],
        keywords: 'plan per week skipped weeks holiday flag',
      },
    ],
  },
  {
    id: 'tasks',
    title: 'Tasks',
    intro: 'Plan, assign and track the team\'s work.',
    topics: [
      {
        heading: 'Creating tasks',
        steps: [
          'Fast: type a title in the "+ Add task" box at the bottom of any column and press Enter. The current division and assignee filters carry over.',
          'Full: press "+ New task" for the form: title, English title (optional), description, assignee, due date, status, priority and division. Open "More options" for the start date, project, parts, links, checklist and repeat.',
        ],
        tips: ['Duplicate (in the task form) makes a copy back in the first status with the checklist unticked.'],
        images: [{ src: 'guide/task-form.jpg', alt: 'The task form', caption: 'The task form. "More options" holds the start date, project, parts, links, checklist and repeat.' }],
        keywords: 'new add create quick add duplicate copy english title',
      },
      {
        heading: 'Statuses',
        body: ['Tasks move through statuses (To do, Doing, Done by default). Press Statuses to add, rename, reorder or remove them with {trash}.'],
        steps: [
          'Tick "Finished" on the status(es) that mean a task is done. Finished tasks are never overdue and count for streaks and stats.',
          'Tick "Blocked" on a status such as Blocked. Moving a task there asks why, and the reason shows on the card.',
        ],
        tips: ['You cannot delete a status that still has tasks in it.'],
        keywords: 'statuses columns finished blocked custom',
      },
      {
        heading: 'Assignees, divisions and dates',
        body: [
          'A task has one assignee: a student or a mentor. Its colour comes from its division. Dates show as dd/mm/yy.',
          'Mentors are only names, listed in Settings → Team → Mentors. A task given to a mentor is not offered to students and does not count in the student statistics; the Stats view shows mentors in a table of their own. An admin or task lead marks it done.',
          'Pick a start and due date to make a range (wiring the robot: 3 days). Tasks with dates appear in the Calendar, Timeline and workload views and sync to Google Calendar.',
        ],
        keywords: 'assign student mentor colour division date range',
      },
      {
        heading: 'Waiting on other tasks',
        body: [
          'In the task form, "Waits for" lists the tasks that must be finished first. While any of them is unfinished the task shows a lock, stays in the first status, and cannot be scheduled to start before the prerequisite ends (the same day is fine).',
          'If you add a prerequisite to a task that is already in progress, it is moved back to the first status with a notice.',
        ],
        keywords: 'dependency waits for prerequisite lock blocked order',
      },
      {
        heading: 'Needs parts and robot systems',
        body: [
          'Under "Needs parts" pick products from your inventory. While a part is still on the to-buy list the task shows "Waiting for parts" and is locked. Log the purchase on Orders and the task unlocks by itself. Remove a part from the list with {trash}.',
          'A task can also be tagged with a robot system (from Systems). Use the "All systems" filter to see one system\'s tasks.',
        ],
        keywords: 'parts order inventory system link unlock',
      },
      {
        heading: 'Checklists, comments, links and projects',
        body: [
          'Checklist: small steps inside a task; the card shows progress like 2/5. Remove a step, link or part with {trash}.',
          'Comments: a running discussion on the task. Links: Onshape documents, drawings, photos (web addresses only). Project: a free-text group name such as "Drivetrain v2" - see the Projects view for a progress bar per project.',
          'History (in the task form) lists who changed what and when.',
        ],
        keywords: 'checklist comment link project history notes',
      },
      {
        heading: 'Repeating tasks',
        body: ['Set "Repeats" to every day, week, 2 weeks or month. When you finish the task, the next copy is created with the dates moved on and the checklist reset. A task needs a start or due date to repeat, and it only creates the next copy once.'],
        keywords: 'repeat recurring weekly',
      },
      {
        heading: 'Student finish approval',
        body: [
          'An assignee who is not a lead can move their own task between the unfinished statuses, tick the checklist, comment, and press "Request done". They cannot move it to Done themselves.',
          'It shows up in the "Needs you" block at the top of Tasks under "Waiting for your approval", and the card on the board shows "Awaiting approval". Approve done moves it to the first Finished status; Send back clears the request and lets you leave a note, which goes into the task comments.',
        ],
        images: [{ src: 'guide/tasks-needs-you.jpg', alt: 'The Needs you block', caption: 'The "Needs you" block: a finish request waiting for approval, a student task request and a blocked task.' }],
        keywords: 'approve request done send back assignee',
      },
      {
        heading: 'Task requests from students',
        body: [
          'Any student can ask for a task. Requests appear in the "Needs you" block at the top of Tasks, for you and the task leads.',
          '{check} opens the new-task form already filled in with the request. {trash} declines it: you can type an optional reason that the student sees, then press Decline.',
        ],
        images: [{ src: 'guide/tasks-needs-you.jpg', alt: 'Task requests', caption: 'Requests sit in the "Needs you" block with {check} and {trash}.' }],
        keywords: 'request propose suggest accept decline',
      },
      {
        heading: 'Views',
        body: [
          'Board: a column per status, drag cards between them. List: ordered by date. This week: what is overdue and due, day by day, then next week and later. Calendar: drag a task onto a day, move it, stretch it from either end, drop it on "No date" to clear its dates, or drop it on "Unassigned" to take its assignee off.',
          'Under "More views...": Stats: open, overdue, finished per week, by division and student. Workload: who is busy over the next two weeks. Projects: progress per project. Timeline: a Gantt-style view with arrows for dependencies.',
        ],
        images: [
          { src: 'guide/tasks-board.jpg', alt: 'Board view', caption: 'Board: a column per status. A lock shows a task waiting on another; "Awaiting approval" a finish request.' },
          { src: 'guide/tasks-week.jpg', alt: 'This week view', caption: 'This week: overdue and upcoming tasks, day by day.' },
          { src: 'guide/tasks-calendar.jpg', alt: 'Calendar view', caption: 'Calendar: drag tasks onto days and stretch them. A lock marks a task that is waiting on another.' },
          { src: 'guide/tasks-timeline.jpg', alt: 'Timeline view', caption: 'Timeline: bars per task with arrows for dependencies.' },
          { src: 'guide/tasks-workload.jpg', alt: 'Workload view', caption: 'Workload: how many open tasks each student has over the next two weeks.' },
        ],
        keywords: 'board list calendar stats workload projects timeline gantt drag',
      },
      {
        heading: 'Undo, deleting and hiding old tasks',
        body: [
          'After a drag, move, reschedule or unassign, an Undo bar appears for a few seconds.',
          'Deleting a task (press Delete in its form) also shows the Undo bar, and the task waits in Settings → Account & data → Recently deleted for 30 days. A restored task comes back with its comments, checklist and dates; it just gets a fresh Google Calendar entry the next time dates sync.',
          'Tasks finished more than two weeks ago are hidden to keep the board clean. Tick "Show finished over 2 weeks ago" to see them. Stats always count everything.',
        ],
        keywords: 'undo archive hide old finished delete restore',
      },
      {
        heading: 'Google Calendar',
        body: ['Every task with a date syncs to the team Google Calendar as a multi-day entry. Syncing happens from an admin\'s browser after connecting in Settings → Account & data → Google Calendar. Changes made by task leads sync the next time an admin opens Tasks.'],
        keywords: 'google calendar sync connect',
      },
      {
        heading: 'Celebrations, streak and reminders',
        body: [
          'Finishing a task plays a short confetti burst. The Tasks streak tab on the Dashboard and the student Streaks page counts finished tasks in a row.',
          'The Dashboard\'s "Needs attention" card lists finish requests, task requests, overdue tasks and tasks due in 3 days. Students see a badge on their Tasks tab for their own overdue or soon-due tasks.',
        ],
        keywords: 'confetti streak reminder badge attention overdue',
      },
    ],
  },
  {
    id: 'competition',
    title: 'Competition',
    intro: 'Matches, the robot\'s checklists and how we did.',
    topics: [
      {
        heading: 'Adding a match',
        steps: [
          'Open Competition and press "+ Add match".',
          'Write the match name (for example Qualification 12), the date, the time and the event.',
          'Choose which alliance we are on (Red or Blue) and type the team numbers of both alliances. The preview shows who plays whom; our own team number is already in.',
          'Save. Upcoming matches are listed first, the soonest on top, and played matches below.',
        ],
        keywords: 'competition match preview alliance red blue teams add event qualification',
      },
      {
        heading: 'Getting the match setup from The Blue Alliance',
        steps: [
          'Get a free read key on thebluealliance.com: Account, then Read API Keys.',
          'On the Competition tab press "Update from The Blue Alliance" and paste the key once. It is saved for the admins of your team; students cannot see it.',
          'From then on one press fetches your team\'s matches at the event that is on (or the next one): the teams on each alliance, the time and, once a match is played, the alliance scores. Turn on "Update automatically every 2 minutes" and the schedule and scores fill in by themselves while the tab is open.',
        ],
        tips: ['The Blue Alliance only fills in the teams, the time and the alliance scores. How we did, the points our robot scored, the battery, the checklists and the notes are yours to fill in - an update never changes them. "Other event or key..." lets you pick another event or change the key.'],
        keywords: 'blue alliance tba import update schedule event key api matches teams scores automatic',
      },
      {
        heading: 'The next match and the season at a glance',
        body: [
          'The next upcoming match is shown on top with both alliances and how far each checklist is. Under it: our record, the average score, the average rating, the average points our robot scored (once you type them in) and, for each battery, how many matches it was in and our record with it.',
          'Once your matches come from more than one event (for example a district event and the off-season one), buttons above the list let you look at one event at a time: the list, the record, the averages, the batteries and the CSV then cover only that event. "All events" shows everything together.',
          'A new match starts from the last one: the same event and the next number. If you pick the same battery as in the previous match you get a reminder to make sure it was swapped or recharged. {download} exports all matches as a CSV, including what was not checked.',
        ],
        keywords: 'next match record average score rating points battery summary export csv',
      },
      {
        heading: 'The pre-match checklists and the warning',
        body: [
          'Every match has three checklists: mechanical, electrical and software. Tick each item as it is checked. While anything is not ticked, a yellow warning above the checklists says how many items are open and in which section, and the match shows a ⚠ in the list.',
          'When the checklists are done press "OK - ready for the match". If something is still not ticked, the site shows the warning with the open items and asks "Approve anyway?". If you confirm, the match is saved as approved with warnings.',
          'From then on the match keeps saying "Approved with warnings" and lists exactly what was not checked, who approved it and when - even if the checklists are edited later. Tick more and press OK again to update the approval.',
        ],
        tips: ['The badge in the Checklists column shows the same: Approved, Approved with warnings, not checked (a number) or Not started. Hover it to see the open items.'],
        keywords: 'checklist warning approve ok mechanical electrical software not checked pre-match pit',
      },
      {
        heading: 'Battery, result and how we did',
        body: [
          'Write the battery used - a number or a name; the box suggests the ones you used before. The red and blue scores come from The Blue Alliance once the match is played (you can also type them); the match then shows whether we won, lost or tied, from the alliance we were on.',
          'Give a rating from 1 to 5, type the points our robot scored and write notes on how the robot did: autonomous, teleop, endgame, what broke and what to fix before the next match. These are yours - an update from The Blue Alliance never changes them.',
        ],
        keywords: 'battery result score win loss tie performance rating points notes',
      },
      {
        heading: 'Using it with no signal (the stadium)',
        steps: [
          'Do this once, at home or at the pit with internet: open AttendX and sign in on each phone or laptop that will be used, then open the Competition tab and leave it open for a moment. Everything is then saved on the device - the app itself and your matches and checklists. The line at the top of the tab says "✓ Everything is saved. This also works with no signal." when it is ready.',
          'On a phone, add AttendX to the home screen (the browser menu: "Add to Home Screen" / "Install app"). Without that, some phones clear what a website saved after a few days.',
          'At the stadium open AttendX as usual. Tick the checklists, press OK, write the battery, the result and how we did and press Save - all of it works with no signal. The line at the top then says the change is saved on the device and waiting to upload.',
          'When the phone has internet again the changes go up by themselves (it can take up to a minute) and the line goes back to "✓ Everything is saved". Nothing has to be pressed. Keep the app open until it says so.',
        ],
        tips: [
          'The Blue Alliance update (teams, times, scores) needs internet - do it before you go in, or when you are out again. Do not sign out and do not clear the browser data while changes are still waiting to upload, or they are lost. If two people change the same match with no signal, the one that uploads last wins - agree who fills in each match. The very first sign-in always needs internet.',
        ],
        keywords: 'offline no signal stadium reception internet connection wifi sync upload install home screen pwa',
      },
      {
        heading: 'Editing the checklists',
        body: [
          'On the Competition tab press Checklists. Each of the three lists starts with built-in items; add the items that are missing for your robot and remove those that do not apply with {trash}, then Save. The change applies to every match. A match that was approved keeps its own record of what was open.',
          '"Back to the built-in lists" puts the original items back. The Competition tab is for admins only for now - students do not see it.',
        ],
        keywords: 'edit checklists items add remove reset built-in',
      },
      {
        heading: 'Tracking the batteries',
        steps: [
          'Open the Batteries tab: one card per battery. Press the dashed "+" card to add one, with the label written on it (like B7) and its season (like 2026). The same number can be used again every season; the newest season is open and older seasons fold away below it.',
          'Test the battery with the CTRE Battery Beak, then press the "+" on its card and copy what the Beak shows: V0 (voltage with no load), V2 (voltage under load 2) and the internal resistance, typed in ohms exactly as the Beak shows it (0.010 is 10 mΩ). V1 and Charge are optional. The Beak works the resistance out itself, so there is no need to measure the current.',
          'The colour of the card says what the battery is for: green is ready for competition (up to 15 mΩ), yellow for practice (over 15 and up to 20 mΩ), red for isolated testing only (over 20 mΩ). The ring shows its last resistance and the line below it the last readings.',
          'Tap the number of a battery to see all its readings, edit it, retire it or delete it. A retired battery keeps its readings and moves to "Retired". Test a battery that is fully charged and has rested for a while, so the numbers can be compared from one test to the next.',
        ],
        tips: ['Students see the same tab in their own menu: they can add batteries and readings, but only admins can edit, retire or delete.'],
        keywords: 'battery batteries voltage current amps internal resistance milliohm tester log reading health retire',
      },
    ],
  },
  {
    id: 'progress',
    title: 'Trainings, certifications and community hours',
    intro: 'What students have learned and given back.',
    topics: [
      {
        heading: 'Trainings',
        body: [
          'Progress → Trainings. Define the trainings your team needs, optionally scoped to a division or sub-division so students only see what applies to them. Add sub-trainings and target dates, then tick completions straight from the table.',
          'Use {pencil} to change a training and {trash} to delete it. A training can have an English name for English mode.',
        ],
        keywords: 'training complete tick scope sub-training',
      },
      {
        heading: 'Certifications',
        body: [
          'Progress → Certifications. A certification bundles trainings. A student earns it automatically once they have completed every required training - there is no manual step. If a required training is later deleted, it simply stops being required.',
          'Each card has {pencil} and {trash}. Like trainings, a certification can have an English name.',
        ],
        tips: ['The progress badge on each training counts only students still on the team.'],
        keywords: 'certification certified earn required',
      },
      {
        heading: 'Community hours',
        body: [
          'Settings → Schedule → Community hours sets the target and the types of work. Students log their own hours from their Community Hours page; each entry feeds their streak and progress.',
          'Progress → Community lists every entry. {download} exports it as a CSV and {trash} deletes a wrong entry.',
        ],
        keywords: 'community hours log target',
      },
    ],
  },
  {
    id: 'parts',
    title: 'Parts and money',
    intro: 'Inventory, orders, borrowing and robot systems.',
    topics: [
      {
        heading: 'Inventory',
        body: [
          'A categorized catalog of everything the team owns, with filters, product types and quantities. Product types can define their own fields and a "to buy" formula.',
          'At the top: {download} exports the catalog as CSV and {upload} imports one. Each row has {pencil} and {trash}.',
        ],
        keywords: 'inventory products stock catalog import export csv',
      },
      {
        heading: 'Orders and purchases',
        body: [
          'Orders shows what still needs buying: how many are wanted versus in stock, by supplier and category. Log purchases in the cart; stock goes up and the item leaves the to-buy list.',
          '{download} (top) exports the order list with filters. In "Log a purchase" you can import an invoice with "Import from an order CSV" (other formats are rejected); {trash} removes a line from the cart.',
          'Under Bought, each logged purchase has {undo} (revert: the purchase is undone completely and the stock comes back out) and {trash} (dismiss: only hides the row, nothing else changes). {download} exports the bought list.',
        ],
        keywords: 'orders buy purchase cart invoice csv export revert dismiss bought',
      },
      {
        heading: 'Order ranges and spools',
        body: [
          'Settings → Products → Suppliers has an optional order range per supplier (for example free shipping from 45 USD, customs under 75 USD). Orders tells you whether a supplier\'s total fits whole shipments.',
          'Products sold in spools can list spool sizes (like "7.6 m = 54, 15.2 m = 104"); Orders then suggests the cheapest combination that covers what you need.',
        ],
        keywords: 'range shipment spool wire supplier minimum maximum',
      },
      {
        heading: 'Budget and currencies',
        body: ['Settings → Products → Budget and Currencies set your budget and exchange rates. The Dashboard shows spending by category and supplier.'],
        keywords: 'budget currency money spend',
      },
      {
        heading: 'Student order requests',
        body: ['Students request a product from their Request Order page. Requests land on Orders under "Student requests": {check} accepts it (it becomes a product to buy) and {trash} declines it.'],
        keywords: 'request product student order accept decline',
      },
      {
        heading: 'Borrowing',
        body: [
          'Track items you lend to or borrow from other teams and what they owe you. Use "+ We borrowed" or "+ We lent" to add one.',
          'On an open loan {check} marks it returned. On the history list {undo} marks it as not returned again. {pencil} edits and {trash} deletes. {download} exports the list.',
        ],
        keywords: 'lend borrow loan other team returned',
      },
      {
        heading: 'Systems',
        body: [
          'Model the robot\'s systems and the parts each needs. A system claims items from inventory, shortfalls can become order requests, and consumable parts adjust real stock.',
          'Each system has {pencil}, {download} (export its parts as CSV) and {trash}.',
        ],
        keywords: 'systems robot parts claim',
      },
    ],
  },
  {
    id: 'overview',
    title: 'Dashboard, streaks and settings',
    intro: 'The big picture and where to change things.',
    topics: [
      {
        heading: 'Dashboard and streaks',
        body: [
          'The Dashboard shows attendance, training completion, certification coverage, budget breakdowns, events, top streaks and the Needs attention card.',
          'Streaks: Training, Community, Attendance and Tasks. Training and community streaks add one per completion and reset after the "streak reset days" in Settings. Attendance resets on an absence. The Tasks streak adds one per finished task.',
        ],
        images: [{ src: 'guide/dashboard.jpg', alt: 'The dashboard', caption: 'The dashboard with the Needs attention card on top.' }],
        keywords: 'dashboard streak leaderboard reset days',
      },
      {
        heading: 'What lives in Settings',
        body: [
          'Settings has four tabs. Team: Divisions, Team number, Attendance plans (with skipped weeks and week start), Mentors, Codes, and the minimum attendance and streak reset days. Products: Budget, Product categories, Suppliers, Product types and Currencies. Schedule: Events and Community hours. Account & data: Your account, Google Calendar, Reported problems, Recently deleted, Backup and Offline export.',
        ],
        keywords: 'settings configure codes tabs',
      },
      {
        heading: 'Recently deleted',
        body: [
          'Settings → Account & data → Recently deleted lists students, meetings, tasks and matches that were deleted in the last 30 days, newest first, with the date.',
          '{undo} puts one back exactly as it was (the same data, so everything linked to it connects again). {trash} deletes it for good. Anything older than 30 days is removed by itself.',
          'Trainings, certifications, parts, systems and loans are not kept here - deleting those cannot be undone.',
        ],
        images: [{ src: 'guide/settings-data.jpg', alt: 'Settings, Account and data tab', caption: 'Settings → Account & data: Recently deleted, Backup and Reported problems.' }],
        keywords: 'recently deleted trash restore recover undo bin',
      },
      {
        heading: 'Backup',
        body: [
          'Settings → Account & data → Backup → "Download backup" saves everything your team has on the site (students, meetings with attendance, trainings, tasks, parts, purchases, systems, loans, community logs and settings) as one JSON file named like attendx-backup-3211-2026-12-02.json.',
          'Tick "Include the change log" to add the audit log (it is large). The file contains your team codes, so keep it private. It is a copy for safekeeping - there is no restore button yet.',
        ],
        keywords: 'backup download save copy export data json',
      },
      {
        heading: 'Reported problems',
        body: [
          'If a page crashes or something unexpected fails while an admin is using the site, a short note is saved and shown in Settings → Account & data → Reported problems: when, who, which page and the error. Hover the problem text for the technical details.',
          'The person sees "Something went wrong on this page" with a Reload button instead of a blank screen. Clear all empties the list; notes older than 30 days are removed by themselves.',
          'Today only admin pages report problems. Student pages do not report yet.',
        ],
        keywords: 'errors problems crash bug reported report broken',
      },
      {
        heading: 'Audit log and exports',
        body: ['Every change is recorded with who made it and when (Settings → Log). Tables can be downloaded as CSV with {download}.'],
        keywords: 'log history who changed export csv',
      },
    ],
  },
  {
    id: 'help',
    title: 'Troubleshooting',
    intro: 'The usual "why can\'t I...?" answers.',
    topics: [
      {
        heading: 'I deleted something by mistake',
        body: ['For a student, meeting, task or match, press Undo on the bar at the bottom straight away, or open Settings → Account & data → Recently deleted within 30 days and press {undo}. Trainings, parts, systems and loans cannot be restored.'],
        keywords: 'deleted mistake undo restore recover lost',
      },
      {
        heading: 'There are two meetings on the same day',
        body: ['If one has a wrong date, press {pencil} on it and fix the date. If it is a real extra copy, check which one has attendance marked and press {trash} on the other. The site now asks before saving a second meeting on a day that already has one.'],
        keywords: 'duplicate meeting twice same date wrong date',
      },
      {
        heading: 'A task will not move or be scheduled',
        body: [
          'A lock icon means it is waiting on another task or a part. Finish that task, or log the part\'s purchase on Orders.',
          'A task cannot start before its prerequisite ends. A student cannot move a task to Done - they request it and a lead approves.',
        ],
        keywords: 'cannot move locked waiting refuse',
      },
      {
        heading: 'A student cannot see or change something',
        body: ['Plain students only see their own tasks. If a lead\'s changes are refused, they may have just been removed as a lead: have them sign out and back in.'],
        keywords: 'student cannot permission lead refused not saved',
      },
      {
        heading: 'Something is in Hebrew in English mode',
        body: ['Names you typed in Hebrew stay Hebrew until you add the English name in the form (trainings, certifications, meetings, tasks). Student names and community types have no English version. Everything else is translated.'],
        keywords: 'hebrew english language not translated',
      },
      {
        heading: 'Numbers look wrong',
        body: ['Percentages are recalculated from raw records, so wrong numbers usually mean a record is missing or a week was skipped. Check the session\'s cells and Settings → skipped weeks.'],
        keywords: 'wrong percentage progress',
      },
      {
        heading: 'Google Calendar stopped syncing',
        body: ['Reconnect in Settings → Account & data → Google Calendar and open Tasks again; anything that changed meanwhile is caught up.'],
        keywords: 'google calendar reconnect',
      },
      {
        heading: 'A page shows an error or looks broken',
        body: ['Press Reload. If it keeps happening, look in Settings → Account & data → Reported problems for the error and tell whoever looks after the site. After a new version of the site is published, an old open tab may need a reload too.'],
        keywords: 'error crash broken reload blank',
      },
      {
        heading: 'A quota notice appears',
        body: ['The site runs on a free plan and shows a notice when the daily limit is reached. It resets daily.'],
        keywords: 'quota limit free tier',
      },
    ],
  },
]

export const STUDENT_GUIDE = [
  {
    id: 'signin',
    title: 'Getting started',
    intro: 'Getting into the site and finding your way around.',
    topics: [
      {
        heading: 'How to sign in',
        steps: ['Open the site and press "Log in as a student".', 'Enter your team number and the student code from your mentors.', 'Pick your name from the list.'],
        tips: ['If you reload the page you have to sign in again. Use the links at the top to move around.'],
        keywords: 'login code team number name',
      },
      {
        heading: 'The pages',
        body: [
          'The top bar has: Community Hours (log your hours), Request Order (ask for a part), My Systems, Tasks, My Profile, Streaks and Guide.',
          'Press your name at the top to switch to someone else, and use the language button to switch between English and Hebrew.',
        ],
        keywords: 'menu pages tabs navigation top bar',
      },
      {
        heading: 'English and Hebrew',
        body: ['Press the language button (עברית / English) at the top right. The whole site changes - and in Hebrew it reads right to left. The choice is remembered on your phone or computer. Some names are shown as the mentors typed them, so you may still see a few Hebrew names in English mode.'],
        keywords: 'language hebrew english switch translate',
      },
    ],
  },
  {
    id: 'tasks',
    title: 'Tasks',
    intro: 'Your work for the team, step by step.',
    topics: [
      {
        heading: 'Your tasks',
        body: [
          'The Tasks tab shows the tasks assigned to you. The "Due this week" box lists what is overdue or due in the next 7 days, and a badge on the tab counts your tasks that are overdue (red) or due within 3 days.',
          'Switch between Board, List, Calendar and This week at the top ("More views..." has the rest). Click a task to open it.',
        ],
        images: [{ src: 'guide/student-tasks.jpg', alt: 'A student\'s My Tasks page', caption: 'My Tasks: the Due this week box, the badge on the tab, and your board.' }],
        keywords: 'my tasks due week badge board list calendar',
      },
      {
        heading: 'Working on a task',
        steps: [
          'Open the task and read the description, the dates and any links.',
          'Move it between To do, Doing and Blocked with the status box on the card. If you pick Blocked, you will be asked why.',
          'Tick checklist items as you finish them and add comments to tell people how it is going.',
          'When it is finished, press "Request done". A lead or mentor approves it - you cannot move it to Done yourself. You will see a confetti burst when it is approved.',
        ],
        tips: ['A lock means the task is waiting on another task or on a part being bought, so it cannot be started yet.'],
        images: [{ src: 'guide/student-task.jpg', alt: 'A task opened by a student', caption: 'Open a task to change its status, tick the checklist, comment, or press Request done.' }],
        keywords: 'status move blocked checklist comment request done approve',
      },
      {
        heading: 'If a mentor sends it back',
        body: ['If the finish request is sent back, the task goes back to your board and there is a note in the comments saying what is missing. Fix it and press "Request done" again.'],
        keywords: 'send back rejected not approved again',
      },
      {
        heading: 'Asking for a new task',
        body: ['Press "Request a task", say what needs doing, and send it. You can see whether it is waiting, accepted or declined (with the reason) under "Your task requests".'],
        keywords: 'request suggest new task',
      },
      {
        heading: 'If you are a task lead',
        body: [
          'You see every task, can create, edit, assign and move them, approve finish requests, and decide task requests: {check} accepts a request (it opens the new-task form filled in) and {trash} declines it, with an optional reason the student sees.',
          'If you delete a task by mistake, press Undo on the bar that appears. If a change does not save, you may have just lost lead status - sign out and back in.',
        ],
        keywords: 'lead approve decline create edit accept delete undo',
      },
    ],
  },
  {
    id: 'hours',
    title: 'Community hours and orders',
    intro: 'Logging your work and asking for parts.',
    topics: [
      {
        heading: 'Log community hours',
        steps: ['Open Community Hours and pick your name if asked.', 'Choose the community type, enter the hours and the date, and add a note about what you did if you like.', 'Press Submit. Each entry counts towards your target and your streak.'],
        tips: ['If you logged something wrong, tell a mentor - they can delete the entry.'],
        images: [{ src: 'guide/student-hours.jpg', alt: 'The Log community hours page', caption: 'Log community hours: type, hours, date and notes, then Submit. The line under the title shows your total against the target.' }],
        keywords: 'hours log community',
      },
      {
        heading: 'Request an order',
        steps: ['Open Request Order.', 'Fill in the product you need and the wanted count.', 'Press "+ Request product". Mentors accept or decline requests on their Orders page.'],
        keywords: 'order request product parts',
      },
      {
        heading: 'My Systems',
        body: ['Plan the parts your robot system uses. The page shows live availability that accounts for what everyone else has claimed. Use {pencil} to change a system and {trash} to delete one.'],
        keywords: 'systems parts claim availability',
      },
    ],
  },
  {
    id: 'batteries',
    title: 'Batteries',
    intro: 'Which battery is ready for what.',
    topics: [
      {
        heading: 'Logging a battery test',
        steps: [
          'Open Batteries: one card per battery. The colour says what it is for: green is ready for competition, yellow for practice, red for isolated testing only.',
          'Test the battery with the CTRE Battery Beak, then press the "+" on its card and copy what the Beak shows: V0, V2 and the resistance in ohms exactly as shown (0.010 is 10 mΩ). V1 and Charge are optional.',
          'A battery that is not on the page yet? Press the dashed "+" card, type the label written on it (like B7) and its season (like 2026).',
        ],
        tips: ['You can add batteries and readings but not change or delete them. If something was logged wrong, tell a mentor.'],
        keywords: 'battery batteries beak resistance voltage test competition practice',
      },
    ],
  },
  {
    id: 'progress',
    title: 'Your progress',
    intro: 'Where you stand.',
    topics: [
      {
        heading: 'My Profile',
        body: [
          'Your attendance, trainings, certifications and streaks in one place. The cards at the top show your attendance percentage and plan, how many meetings you were present / late / absent / excused, trainings completed, your streak and your community hours; your attendance history is below. You earn a certification automatically when you finish all its trainings.',
          'Your attendance percentage counts the meetings you were present or late for, out of the ones you were present, late or absent. Excused meetings and optional meetings you skipped do not count against you.',
        ],
        images: [{ src: 'guide/student-profile.jpg', alt: 'A student\'s My Profile page', caption: 'My Profile: attendance, present / late / absent / excused, trainings, streak and community hours.' }],
        keywords: 'profile attendance training certification percent',
      },
      {
        heading: 'Streaks',
        body: ['The Streaks page ranks the team on Training, Community, Attendance and Tasks streaks, with your own row highlighted. Keep finishing things regularly - streaks reset after a few days without progress.'],
        keywords: 'streak leaderboard rank',
      },
    ],
  },
  {
    id: 'symbols',
    title: 'Reading the symbols',
    intro: 'The small buttons you may see, mostly if you are a task lead.',
    topics: [
      {
        heading: 'What the symbols mean',
        body: [
          'Many buttons are small symbols instead of words. The same symbol always means the same thing. Hover over one (or press and hold on a phone) to see its name.',
          '{check} Accept. {undo} Undo or restore. {pencil} Edit. {download} Download a file. {upload} Upload a file. {trash} Delete, remove or decline - it is the red one and always last.',
        ],
        keywords: 'symbols icons buttons pencil trash edit delete check undo meaning',
      },
    ],
  },
]
