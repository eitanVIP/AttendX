import { GRADES } from './constants'

// Training completion per division, broken down by grade - plus a leading
// "General" block of its own for trainings with no scopeDivision at all
// (every active student, not scoped to any particular division). Each
// block only counts trainings actually scoped to THAT block: a division's
// numbers never include General's trainings, and a student who belongs to
// two divisions doesn't have one division's trainings bleed into the
// other's total - unlike trainingAppliesToStudent's "any division the
// student is in" check (right for a student's own profile, wrong for a
// chart trying to isolate one division's completion), each block pre-
// filters `trainings` down to its own scope before handing them to
// studentTrainingStats. Grades with no students in a block are left out;
// students without a grade pool under "—".
export function trainingCompletionByGrade(students, trainings, divisions) {
  const blocks = [
    { label: 'General', inBlock: (s) => s.active, ownTrainings: (t) => !t.scopeDivision },
    ...divisions.map((division) => ({
      label: division,
      inBlock: (s) => s.active && s.divisions.includes(division),
      ownTrainings: (t) => t.scopeDivision === division,
    })),
  ]
  return blocks
    .map(({ label, inBlock, ownTrainings }) => {
      const inScope = students.filter(inBlock)
      const scoped = trainings.filter(ownTrainings)
      const grades = [...GRADES, '—'].filter((g) => inScope.some((s) => (s.grade || '—') === g))
      const rows = grades
        .map((grade) => {
          const members = inScope.filter((s) => (s.grade || '—') === grade)
          let completed = 0
          let total = 0
          for (const s of members) {
            const stats = studentTrainingStats(s, scoped)
            completed += stats.completed
            total += stats.total
          }
          return {
            grade,
            students: members.length,
            completed,
            total,
            percent: total > 0 ? Math.round((completed / total) * 100) : null,
          }
        })
        .filter((row) => row.total > 0)
      return { division: label, rows }
    })
    .filter((block) => block.rows.length > 0)
}

export function trainingScopeStudents(training, students) {
  return students.filter((s) => s.active && trainingAppliesToStudent(training, s))
}

// How many people a training actually needs, judged by the certifications
// that require it: the highest headcount any of them asks for (a cert with
// no target of its own means every active student). A sub-training counts
// as required whenever its parent is. Null when no certification needs it.
export function certTargetForTraining(training, allTrainings, students) {
  const ids = [training.id, training.parentTrainingId].filter(Boolean)
  const certs = (allTrainings || []).filter(
    (t) => t.category === 'professional' && (t.requiredTrainingIds || []).some((id) => ids.includes(id))
  )
  if (certs.length === 0) return null
  const activeCount = students.filter((s) => s.active).length
  return Math.max(...certs.map((c) => c.targetCount ?? activeCount))
}

// Target: a training's own explicit targetCount if it has one, otherwise
// what the certifications requiring it need (see certTargetForTraining),
// otherwise everyone in its division/subdivision scope.
export function trainingProgress(training, students, allTrainings) {
  // Only students still on the team count: deleting a student doesn't clear
  // their id from completedStudentIds, and a ghost check shouldn't add up.
  const known = new Set(students.map((s) => s.id))
  const completed = (training.completedStudentIds || []).filter((id) => known.has(id)).length
  const target =
    training.targetCount ??
    certTargetForTraining(training, allTrainings, students) ??
    trainingScopeStudents(training, students).length
  const percent = target > 0 ? Math.round((completed / target) * 100) : null
  return {
    completed,
    target,
    percent,
    missing: Math.max(target - completed, 0),
    onTarget: completed >= target && target > 0,
  }
}

// A training a student's own completion aggregates (streaks, "trainings
// completed" stats, cert requirement eligibility) should actually count -
// excludes certifications (their own "category: professional" docs track a
// target headcount, not a per-student checkbox the way a training does)
// and sub-trainings (see trainingCompletionCascade below - a sub-training's
// own completion never counts on its own, only through its parent, once
// every one of its siblings is also done).
export function isCountableTraining(training) {
  return training.category !== 'professional' && !training.parentTrainingId
}

// Every training doc whose completedStudentIds should change for `student`
// as a direct or indirect result of setting `training` to `completed`, plus
// which ONE of those (if any) is the training whose streak contribution
// should actually change - see setTrainingCompletion in actions.js, which
// turns this into the real batch writes. A sub-training's own completion
// never earns streak credit by itself; only its parent's does, whether the
// parent was checked directly or every one of its sub-trainings just
// finished (or un-finished) being complete:
//   - Toggling a plain training (no parent, no subs) just changes itself,
//     and is its own streak target - exactly the old, pre-sub-trainings
//     behaviour.
//   - Toggling a training that HAS sub-trainings cascades the same value
//     onto every one of them (so "the training is done" and "all its
//     sub-trainings are done" can never disagree), and is the streak
//     target itself.
//   - Toggling a sub-training only ever changes that one row directly, but
//     if every sibling is now complete (or, conversely, no longer all
//     complete) the parent's own completion flips to match - and gets
//     credited/reverted as the streak target - so completing the last
//     sub-training finishes the parent, and reopening any one of them
//     un-finishes it.
export function trainingCompletionCascade(allTrainings, training, student, completed) {
  const byId = new Map(allTrainings.map((t) => [t.id, t]))
  const isDone = (t) => (t.id === training.id ? completed : !!t.completedStudentIds?.includes(student.id))

  const changes = [{ training, completed }]
  let streakTarget = { training, completed }

  if (training.parentTrainingId) {
    const parent = byId.get(training.parentTrainingId)
    streakTarget = null
    if (parent) {
      const siblings = allTrainings.filter((t) => t.parentTrainingId === parent.id)
      const allComplete = siblings.length > 0 && siblings.every(isDone)
      const parentDone = !!parent.completedStudentIds?.includes(student.id)
      if (allComplete !== parentDone) {
        changes.push({ training: parent, completed: allComplete })
        streakTarget = { training: parent, completed: allComplete }
      }
    }
  } else {
    for (const sub of allTrainings.filter((t) => t.parentTrainingId === training.id)) {
      if (!!sub.completedStudentIds?.includes(student.id) !== completed) changes.push({ training: sub, completed })
    }
  }

  return { changes, streakTarget }
}

export function trainingAppliesToStudent(training, student) {
  if (training.scopeDivision && !student.divisions.includes(training.scopeDivision)) return false
  if (
    training.scopeSubdivision &&
    !(student.subdivisions[training.scopeDivision] || []).includes(training.scopeSubdivision)
  ) {
    return false
  }
  return true
}

// The same shape of check as trainingAppliesToStudent, but against a scope
// (a division/subdivision pair, e.g. a certification's own scope) rather
// than a real student - used to decide which trainings a cert scoped to
// that division/subdivision could actually require, since a cert can only
// require trainings every student who'd hold it would actually see.
export function trainingAppliesToScope(training, scopeDivision, scopeSubdivision) {
  if (!training.scopeDivision) return true
  if (training.scopeDivision !== scopeDivision) return false
  if (training.scopeSubdivision && training.scopeSubdivision !== scopeSubdivision) return false
  return true
}

// Joins division + subdivision into one group key; NUL can't appear in a
// name typed into Settings, unlike spaces or slashes.
const SCOPE_SEP = ' '

// Groups items that carry scopeDivision/scopeSubdivision fields (trainings
// and certifications alike - see Trainings.jsx and Certifications.jsx) into
// one bucket per division, or per subdivision within it, ordered by the
// team's own division/subdivision order - a scope that no longer matches a
// real division/subdivision (renamed or removed in Settings) still shows,
// after the known ones, rather than silently disappearing. Division-less
// items sort last. Each item's position within its own bucket is whatever
// order it already had in `items` - callers that want a particular order
// (e.g. by the `order` field) should sort before calling this.
export function groupByScope(items, divisions, subdivisionsByDivision) {
  const byScope = new Map()
  for (const item of items) {
    const key = `${item.scopeDivision || ''}${SCOPE_SEP}${item.scopeSubdivision || ''}`
    if (!byScope.has(key)) byScope.set(key, [])
    byScope.get(key).push(item)
  }
  const divisionRank = (d) => {
    if (!d) return Number.MAX_SAFE_INTEGER
    const i = divisions.indexOf(d)
    return i === -1 ? divisions.length : i
  }
  const subdivisionRank = (d, s) => {
    if (!s) return -1
    const subs = subdivisionsByDivision[d] || []
    const i = subs.indexOf(s)
    return i === -1 ? subs.length : i
  }
  return [...byScope.keys()]
    .map((key) => {
      const [d, s] = key.split(SCOPE_SEP)
      return { key, d, s }
    })
    .sort(
      (a, b) =>
        divisionRank(a.d) - divisionRank(b.d) ||
        a.d.localeCompare(b.d) ||
        subdivisionRank(a.d, a.s) - subdivisionRank(b.d, b.s) ||
        a.s.localeCompare(b.s)
    )
    .map(({ key, d, s }) => ({
      key,
      division: d || null,
      subdivision: s || null,
      items: byScope.get(key),
    }))
}

export function studentTrainingStats(student, trainings) {
  const applicable = trainings.filter((t) => trainingAppliesToStudent(t, student))
  const completed = applicable.filter((t) => t.completedStudentIds?.includes(student.id))
  const total = applicable.length
  const percent = total > 0 ? Math.round((completed.length / total) * 100) : null
  return { total, completed: completed.length, percent }
}

// Certifications are earned automatically: an admin picks which trainings
// are required, and a student holds the cert once they've completed every
// one of them - no manual "certify this student" step.
// A required training that has since been deleted is skipped - it can no
// longer be completed, so it must not keep everyone from earning the cert.
export function studentHasCert(cert, studentId, trainings) {
  const required = (cert.requiredTrainingIds || []).filter((tid) => trainings.some((t) => t.id === tid))
  if (required.length === 0) return false
  return required.every((tid) => trainings.find((t) => t.id === tid)?.completedStudentIds?.includes(studentId))
}

// Everyone who holds the cert, inactive students included - that's for
// display; certProgress below counts only active holders toward the target.
export function certHolders(cert, students, trainings) {
  return students.filter((s) => studentHasCert(cert, s.id, trainings))
}

export function certProgress(cert, students, trainings) {
  const activeStudents = students.filter((s) => s.active)
  const completed = certHolders(cert, activeStudents, trainings).length
  const target = cert.targetCount ?? activeStudents.length
  const percent = target > 0 ? Math.round((completed / target) * 100) : null
  return {
    completed,
    target,
    percent,
    missing: Math.max(target - completed, 0),
    onTarget: completed >= target && target > 0,
  }
}
