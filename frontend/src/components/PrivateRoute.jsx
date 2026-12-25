import { Navigate, useLocation } from 'react-router-dom'
import useAuth from '../hooks/useAuth'
import ComfenalcoLoader from './ui/ComfenalcoLoader'

export default function PrivateRoute({ children }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--cf-bg)]">
        <ComfenalcoLoader size="lg" label="Cargando panel de Recreación…" sublabel="Preparando tus solicitudes" fullscreen />
      </div>
    )
  }

  if (user) return children

  const next = `${location.pathname}${location.search}`
  return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />
}
