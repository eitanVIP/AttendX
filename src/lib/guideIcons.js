// The guide's text can contain tokens like {pencil}; the guide page draws each as
// the same little symbol the button has (see components/GuideText.jsx), so the
// guide and the site look the same. Searching treats a token as the words it
// stands for, so typing "edit" still finds a line that shows a pencil.
export const GUIDE_ICON_WORDS = {
  checklist: 'tasks done משימות שבוצעו',
  check: 'accept approve returned אישור קבלה הוחזר',
  undo: 'undo revert restore ביטול שחזור',
  pencil: 'edit עריכה',
  download: 'export download ייצוא הורדה',
  upload: 'import upload ייבוא העלאה',
  trash: 'delete remove decline dismiss מחיקה הסרה דחייה',
}

const TOKEN = /\{(\w+)\}/g

// "Press {pencil} to edit" -> ['Press ', { icon: 'pencil' }, ' to edit']
export function splitIcons(text) {
  const parts = []
  let last = 0
  for (const match of String(text).matchAll(TOKEN)) {
    if (!(match[1] in GUIDE_ICON_WORDS)) continue
    if (match.index > last) parts.push(text.slice(last, match.index))
    parts.push({ icon: match[1] })
    last = match.index + match[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

// The same text for searching: each token becomes the words it stands for.
export function plainGuideText(text) {
  return String(text).replace(TOKEN, (whole, name) => (name in GUIDE_ICON_WORDS ? ` ${GUIDE_ICON_WORDS[name]} ` : whole))
}
