import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import PrivateRoute from './components/PrivateRoute'
import LoginPage from './pages/LoginPage'
import Footer from './components/Footer'
import LazyFallback from './components/ui/LazyFallback'

const DashboardPage = lazy(() => import('./pages/DashboardPage'))

export default function App() {
  return (
    <AuthProvider>
      <div className="flex flex-col min-h-screen bg-[var(--cf-bg)] text-[var(--cf-text)]">
        <div className="flex-grow">
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/dashboard"
              element={
                <PrivateRoute>
                  <Suspense fallback={<LazyFallback fullScreen label="Cargando panel…" />}>
                    <DashboardPage />
                  </Suspense>
                </PrivateRoute>
              }
            />
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </div>
        <Footer />
      </div>
    </AuthProvider>
  )
}
