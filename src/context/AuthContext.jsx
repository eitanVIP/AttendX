import { createContext, useContext } from 'react'

// The context object and its hook live here; the provider that fills it is in
// AuthProvider.jsx. Keeping them apart lets Fast Refresh keep the
// provider's state while it is edited (a file it reloads may only export components).
export const AuthContext = createContext(null)

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
