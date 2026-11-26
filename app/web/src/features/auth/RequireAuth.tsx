import { Navigate, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import type { Role } from '../../lib/http'
import { useAuth } from './AuthContext'

export function RequireAuth({
  children,
  roles,
}: {
  children: ReactNode
  roles?: Role[]
}) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) return <p className="loading">Loading…</p>
  if (!user) {
    const returnTo = location.pathname + location.search
    return (
      <Navigate to={`/login?returnTo=${encodeURIComponent(returnTo)}`} replace />
    )
  }
  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/" replace />
  }
  return <>{children}</>
}
