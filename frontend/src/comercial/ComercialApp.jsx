import { lazy, Suspense, useMemo, useState } from 'react'
import Sidebar from '../components/Sidebar'
import useAuth from '../hooks/useAuth'
import LazyFallback from '../components/ui/LazyFallback'
import ThemeToggler from '../components/ui/ThemeToggler'

const CotizacionesView = lazy(() => import('../components/CotizacionesView'))
const StatsPanel = lazy(() => import('../components/StatsPanel'))
const McpGuideView = lazy(() => import('../components/McpGuideView'))
const JefeMercadeoView = lazy(() => import('./JefeMercadeoView'))
const GestorComercialView = lazy(() => import('./GestorComercialView'))
const PromotorComercialView = lazy(() => import('./PromotorComercialView'))

function rolDe(user) {
  if (user?.is_jefe_mercadeo || user?.cargo === 'Jefe de Mercadeo') return 'jefe'
  if (user?.is_gestor || user?.cargo === 'Gestor Comercial') return 'gestor'
  return 'promotor'
}

export default function ComercialApp() {
  const { user } = useAuth()
  const rol = rolDe(user)
  const inicial = rol === 'jefe' ? 'resumen' : rol === 'gestor' ? 'validacion' : 'inicio'
  const [tab, setTab] = useState(inicial)

  const greeting = useMemo(() => {
    const h = new Date().getHours()
    if (h < 12) return 'Buenos días'
    if (h < 18) return 'Buenas tardes'
    return 'Buenas noches'
  }, [])

  const mostrandoStats = (
    (rol === 'promotor' && tab === 'estadisticas')
    || (rol === 'gestor' && tab === 'estadisticas')
    || (rol === 'jefe' && (tab === 'resumen' || tab === 'estadisticas'))
  )

  return (
    <div className="flex min-h-screen bg-[var(--cf-bg)]">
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
      />
      <div className="flex-1 min-w-0 ml-0 pt-14 lg:ml-[72px] lg:pt-0">
        <div className="app-topbar">
          <ThemeToggler />
        </div>
        <main className={`${mostrandoStats || tab === 'mcp-guia' || tab === 'cotizaciones' ? 'max-w-none px-4 sm:px-6 py-6' : 'max-w-6xl 2xl:max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8'} space-y-4 pb-24`}>
          {tab === 'mcp-guia' ? (
            <Suspense fallback={<LazyFallback label="Cargando guía MCP…" />}>
              <McpGuideView />
            </Suspense>
          ) : !mostrandoStats && (
            <p className="text-ink-400 text-sm">
              {greeting}, {user?.full_name?.split(' ')[0] || user?.username} · {user?.cargo}
            </p>
          )}
          {tab === 'mcp-guia' ? null : mostrandoStats ? (
            <Suspense fallback={<LazyFallback label="Cargando estadísticas…" />}>
              <StatsPanel />
            </Suspense>
          ) : tab === 'cotizaciones' && (rol === 'promotor' || rol === 'gestor') ? (
            <div className="view-enter">
              <Suspense fallback={<LazyFallback label="Cargando cotizaciones…" />}>
                <CotizacionesView />
              </Suspense>
            </div>
          ) : (
            <Suspense fallback={<LazyFallback label="Cargando vista comercial…" />}>
              {rol === 'jefe' ? (
                <JefeMercadeoView tab={tab === 'empresas' || tab === 'calendario' ? tab : 'resumen'} setTab={setTab} />
              ) : rol === 'gestor' ? (
                <GestorComercialView tab={tab === 'calendario' || tab === 'estadisticas' ? tab : 'validacion'} />
              ) : (
                <PromotorComercialView tab={tab === 'calendario' ? 'calendario' : 'inicio'} />
              )}
            </Suspense>
          )}
        </main>
      </div>
    </div>
  )
}
