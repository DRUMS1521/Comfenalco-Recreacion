import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { VistaPanelProvider } from './contexts/VistaPanelContext'
import { NotificacionesProvider } from './contexts/NotificacionesContext'
import NotificationToastContainer from './components/NotificationToastContainer'
import SolicitudDesdeUrlModal from './components/SolicitudDesdeUrlModal'
import PrivateRoute from './components/PrivateRoute'
import LoginPage from './pages/LoginPage'
import SolicitudPublicaPage from './pages/SolicitudPublicaPage'
import Footer from './components/Footer'
import LazyFallback from './components/ui/LazyFallback'
import useAuth from './hooks/useAuth'

const DashboardPage = lazy(() => import('./pages/DashboardPage'))

function RedirectConBusqueda({ to }) {
  const { search } = useLocation()
  return <Navigate to={`${to}${search}`} replace />
}

function PanelAutenticado() {
  const { user } = useAuth()
  return (
    <VistaPanelProvider user={user}>
      <NotificacionesProvider>
        <Suspense fallback={<LazyFallback fullScreen label="Cargando panel…" />}>
          <DashboardPage />
        </Suspense>
        <NotificationToastContainer />
        <SolicitudDesdeUrlModal />
      </NotificacionesProvider>
    </VistaPanelProvider>
  )
}

function AppShell() {
  const { pathname } = useLocation()
  const publica = pathname.startsWith('/solicitud/')
  return (
    <div className="flex flex-col min-h-screen bg-[var(--cf-bg)] text-[var(--cf-text)]">
      <div className="flex-grow">
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/solicitud/:token" element={<SolicitudPublicaPage />} />
          <Route
            path="/dashboard"
            element={
              <PrivateRoute>
                <PanelAutenticado />
              </PrivateRoute>
            }
          />
          <Route path="/" element={<RedirectConBusqueda to="/dashboard" />} />
          <Route path="*" element={<RedirectConBusqueda to="/dashboard" />} />
        </Routes>
      </div>
      {!publica && <Footer />}
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  )
}
