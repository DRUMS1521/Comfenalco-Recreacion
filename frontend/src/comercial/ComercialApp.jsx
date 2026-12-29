import { lazy, Suspense, useState } from 'react'
import Sidebar from '../components/Sidebar'
import useAuth from '../hooks/useAuth'
import LazyFallback from '../components/ui/LazyFallback'
import AppTopbar from '../components/AppTopbar'
import MobileBottomNav from '../components/MobileBottomNav'
import { useVistaPanel } from '../contexts/VistaPanelContext'

const CotizacionesHub = lazy(() => import('../components/CotizacionesHub'))
const StatsPanel = lazy(() => import('../components/StatsPanel'))
const McpGuideView = lazy(() => import('../components/McpGuideView'))
const JefeMercadeoView = lazy(() => import('./JefeMercadeoView'))
const GestorComercialView = lazy(() => import('./GestorComercialView'))
const PromotorComercialView = lazy(() => import('./PromotorComercialView'))
const HomeDashboard = lazy(() => import('../components/HomeDashboard'))
const SolicitudModal = lazy(() => import('../components/SolicitudModal'))
const EmpresasView = lazy(() => import('../components/EmpresasView'))
const AsistenteChat = lazy(() => import('../components/AsistenteChat'))

function rolDe(user) {
  if (user?.is_jefe_mercadeo || user?.cargo === 'Jefe de Mercadeo') return 'jefe'
  if (user?.is_gestor || user?.cargo === 'Gestor Comercial') return 'gestor'
  return 'promotor'
}

export default function ComercialApp() {
  const { user } = useAuth()
  const rol = rolDe(user)
  const { tab, setTab, navegar } = useVistaPanel()
  const [showNueva, setShowNueva] = useState(false)

  const mostrandoStats = (
    (rol === 'promotor' && tab === 'estadisticas')
    || (rol === 'gestor' && tab === 'estadisticas')
    || (rol === 'jefe' && (tab === 'resumen' || tab === 'estadisticas'))
  )
  const vistaHome = tab === 'home'

  const irDesdeInicio = (destino = {}) => {
    if (destino.action === 'nueva_solicitud') {
      setShowNueva(true)
      return
    }
    if (destino.tab) navegar({ vista: destino.tab })
  }

  return (
    <div className="flex min-h-screen bg-[var(--cf-bg)]" data-testid="vista-activa" data-vista={tab}>
      <Sidebar
        tab={tab}
        setTab={setTab}
        isAdmin={false}
        isRecreador={false}
        isPromotor={rol === 'promotor'}
        isGestor={rol === 'gestor'}
        isJefeMercadeo={rol === 'jefe'}
        isSuperAdmin={false}
        isCotizador={false}
        badgeCount={0}
        onNuevaSolicitud={() => setShowNueva(true)}
      />
      <div className="flex-1 min-w-0 ml-0 pt-14 lg:ml-[72px] lg:pt-0">
        <AppTopbar />
        <main className="max-w-none px-0 py-0 pb-24">
          {vistaHome ? (
            <Suspense fallback={<LazyFallback label="Cargando inicio…" />}>
              <HomeDashboard onNavigate={irDesdeInicio} />
            </Suspense>
          ) : tab === 'mcp-guia' ? (
            <Suspense fallback={<LazyFallback label="Cargando guía MCP…" />}>
              <McpGuideView />
            </Suspense>
          ) : mostrandoStats ? (
            <Suspense fallback={<LazyFallback label="Cargando estadísticas…" />}>
              <StatsPanel />
            </Suspense>
          ) : tab === 'cotizaciones' && (rol === 'promotor' || rol === 'gestor' || rol === 'jefe') ? (
            <div className="view-enter">
              <Suspense fallback={<LazyFallback label="Cargando cotizaciones…" />}>
                <CotizacionesHub />
              </Suspense>
            </div>
          ) : tab === 'empresas' && (rol === 'gestor' || rol === 'jefe') ? (
            <Suspense fallback={<LazyFallback label="Cargando empresas…" />}>
              <EmpresasView soloCrear={rol === 'jefe'} />
            </Suspense>
          ) : (
            <Suspense fallback={<LazyFallback label="Cargando vista comercial…" />}>
              {rol === 'jefe' ? (
                <JefeMercadeoView tab={tab === 'calendario' ? tab : 'resumen'} setTab={setTab} />
              ) : rol === 'gestor' ? (
                <GestorComercialView tab={tab === 'calendario' || tab === 'estadisticas' ? tab : 'validacion'} />
              ) : (
                <PromotorComercialView tab={tab === 'calendario' ? 'calendario' : 'inicio'} />
              )}
            </Suspense>
          )}
        </main>
      </div>
      <MobileBottomNav
        tab={tab}
        setTab={setTab}
        isPromotor={rol === 'promotor'}
        isGestor={rol === 'gestor'}
        isJefeMercadeo={rol === 'jefe'}
      />
      {showNueva && (
        <Suspense fallback={<LazyFallback fullScreen label="Cargando formulario…" />}>
          <SolicitudModal onClose={() => setShowNueva(false)} onSuccess={() => setShowNueva(false)} />
        </Suspense>
      )}
      <Suspense fallback={null}>
        <AsistenteChat onNavegar={setTab} />
      </Suspense>
    </div>
  )
}
