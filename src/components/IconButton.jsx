// A small button that is only a symbol (see .icon-btn in index.css). The label
// is what a screen reader says and what shows when the pointer rests on it, so
// the meaning is never lost when the word is left off.
//
// Keep the symbols consistent everywhere: one symbol, one meaning, always in the
// same place in a row of them. Left to right:
//   checklist (tasks done) - check (accept / returned) - undo (revert / restore /
//   not returned) - pencil (edit) - download (export) - upload (import) - trash
// Anything that removes something - delete, decline, dismiss - is the trash can
// (the red one) and sits last; there is no separate "X" for it.
export function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  )
}

export function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v5M14 11v5" />
    </svg>
  )
}

export function ChecklistIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 6.5l1.6 1.6L8 5" />
      <path d="M3.5 12.5l1.6 1.6L8 11" />
      <path d="M3.5 18.5l1.6 1.6L8 17" />
      <path d="M12 7h9M12 13h9M12 19h9" />
    </svg>
  )
}

export function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}

export function UndoIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 14L4 9l5-5" />
      <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
    </svg>
  )
}

export function UploadIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 16V5" />
      <path d="M7 9l5-5 5 5" />
      <path d="M5 20h14" />
    </svg>
  )
}

export function DownloadIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4v11" />
      <path d="M7 11l5 5 5-5" />
      <path d="M5 20h14" />
    </svg>
  )
}

export default function IconButton({ icon: Icon, label, onClick, danger = false, disabled = false }) {
  return (
    <button type="button" className={danger ? 'icon-btn icon-btn-danger' : 'icon-btn'} onClick={onClick} aria-label={label} title={label} disabled={disabled}>
      <Icon />
    </button>
  )
}
