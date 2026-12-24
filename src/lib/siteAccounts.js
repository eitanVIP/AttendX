// Spaces and case differ between two places a name was typed by hand.
const plain = (name) => (name || '').trim().replace(/\s+/g, ' ').toLowerCase()

// The student a website account most likely belongs to: the only one with
// exactly that name, unless another account is already matched to them. A
// mentor still has to confirm it.
export function suggestedStudent(account, students, accounts) {
  const name = plain(account.name)
  const same = students.filter((s) => name && plain(s.fullName) === name)
  if (same.length !== 1 || accounts.some((a) => a.studentId === same[0].id)) return null
  return same[0]
}
