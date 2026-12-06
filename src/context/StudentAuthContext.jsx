import { createContext, useContext } from 'react'

// The context object and its hook live here; the provider that fills it is in
// StudentAuthProvider.jsx. Keeping them apart lets Fast Refresh keep the
// provider's state while it is edited (a file it reloads may only export components).
export const StudentAuthContext = createContext(null)

export function useStudentAuth() {
  const ctx = useContext(StudentAuthContext)
  if (!ctx) throw new Error('useStudentAuth must be used within StudentAuthProvider')
  return ctx
}
