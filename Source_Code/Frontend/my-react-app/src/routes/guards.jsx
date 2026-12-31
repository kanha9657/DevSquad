import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { ROLE_HOME } from '../utils/constants'
import RouteLoader from '../components/common/RouteLoader'

export function RequireAuth() {
  const { user, ready } = useAuth()
  const loc = useLocation()
  if (!ready) return <RouteLoader full />
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />
  return <Outlet />
}

export function RequireRole({ roles }) {
  const { user } = useAuth()
  if (!roles.includes(user.role)) return <Navigate to={ROLE_HOME[user.role]} replace />
  return <Outlet />
}

export function PublicOnly() {
  const { user, ready } = useAuth()
  if (!ready) return <RouteLoader full />
  if (user) return <Navigate to={ROLE_HOME[user.role]} replace />
  return <Outlet />
}

export function HomeRedirect() {
  const { user } = useAuth()
  return <Navigate to={ROLE_HOME[user.role]} replace />
}

/** Public landing page at "/", signed-in users go straight to their dashboard. */
export function HomeGate({ children }) {
  const { user, ready } = useAuth()
  if (!ready) return <RouteLoader full />
  if (user) return <Navigate to={ROLE_HOME[user.role]} replace />
  return children
}
