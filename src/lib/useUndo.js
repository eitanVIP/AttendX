import { useEffect, useRef, useState } from 'react'

// State for the short-lived UndoBar (components/UndoBar.jsx): `offer(message,
// run)` shows it for a few seconds, `clear` hides it. `run` is what Undo does.
export default function useUndo(ms = 8000) {
  const [undo, setUndo] = useState(null)
  const timer = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])

  function clear() {
    clearTimeout(timer.current)
    setUndo(null)
  }

  function offer(message, run) {
    clearTimeout(timer.current)
    setUndo({ message, run })
    timer.current = setTimeout(() => setUndo(null), ms)
  }

  return { undo, offer, clear }
}
