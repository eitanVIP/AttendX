import { useCallback, useEffect, useRef, useState } from 'react'

// True for `ms` after flash() is called: a confirmation that shows briefly
// (a button that turns into a check mark) and then puts itself away.
export function useFlash(ms = 1800) {
  const [on, setOn] = useState(false)
  const timer = useRef(null)
  const flash = useCallback(() => {
    clearTimeout(timer.current)
    setOn(true)
    timer.current = setTimeout(() => setOn(false), ms)
  }, [ms])
  useEffect(() => () => clearTimeout(timer.current), [])
  return [on, flash]
}
