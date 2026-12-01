// A check mark that draws itself in (see .check-draw in index.css). Shown
// inside a button for a moment after something was saved.
export default function CheckMark() {
  return (
    <svg className="check-draw" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" pathLength="1" />
    </svg>
  )
}
