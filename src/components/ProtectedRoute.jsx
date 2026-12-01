import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { t } from '../lib/i18n'

export default function ProtectedRoute({ children }) {
  const { user, team, loading } = useAuth()

  if (loading) return <div className="page-loading">{t('Loading…')}</div>
  if (!user) return <Navigate to="/login" replace />
  if (!team) return <Navigate to="/teams" replace />
  return children
}
