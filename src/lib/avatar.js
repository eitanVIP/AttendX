// The round name badges on tasks (as in Monday or Todoist): up to two
// letters of a person's name, on a colour that stays the same for that name.

export function initials(name = '') {
  const words = String(name).trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  const first = [...words[0]][0] || ''
  const last = words.length > 1 ? [...words[words.length - 1]][0] || '' : ''
  return (first + last).toUpperCase()
}

const HUES = [210, 340, 150, 28, 265, 190, 0, 95, 45, 300]

export function avatarColor(name = '') {
  let hash = 0
  for (const ch of String(name)) hash = (hash * 31 + ch.codePointAt(0)) >>> 0
  return `hsl(${HUES[hash % HUES.length]} 55% 45%)`
}
