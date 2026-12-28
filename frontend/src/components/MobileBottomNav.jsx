import { Calendar, ClipboardList, Home, MoreHorizontal } from 'lucide-react'

function itemsParaRol({
  isAdmin, isRecreador, isPromotor, isGestor, isJefeMercadeo, isCotizador, isSolicitanteArea,
}) {
  if (isCotizador && !isAdmin && !isPromotor && !isRecreador && !isGestor && !isJefeMercadeo) {
    return [
      { key: 'home', label: 'Inicio', icon: Home },
      { key: 'cotizaciones', label: 'Cotizaciones', icon: ClipboardList },
      { key: 'mas', label: 'Más', icon: MoreHorizontal },
    ]
  }
  if (isJefeMercadeo) {
    return [
      { key: 'home', label: 'Inicio', icon: Home },
      { key: 'calendario', label: 'Calendario', icon: Calendar },
      { key: 'empresas', label: 'Empresas', icon: ClipboardList },
      { key: 'mas', label: 'Más', icon: MoreHorizontal },
    ]
  }
  if (isGestor) {
    return [
      { key: 'home', label: 'Inicio', icon: Home },
      { key: 'validacion', label: 'Solicitudes', icon: ClipboardList },
      { key: 'calendario', label: 'Calendario', icon: Calendar },
      { key: 'mas', label: 'Más', icon: MoreHorizontal },
    ]
  }
  if (isPromotor) {
    return [
      { key: 'home', label: 'Inicio', icon: Home },
      { key: 'inicio', label: 'Solicitudes', icon: ClipboardList },
      { key: 'calendario', label: 'Calendario', icon: Calendar },
      { key: 'mas', label: 'Más', icon: MoreHorizontal },
    ]
  }
  if (isSolicitanteArea) {
    return [
      { key: 'home', label: 'Inicio', icon: Home },
      { key: 'lista', label: 'Solicitudes', icon: ClipboardList },
      { key: 'calendario', label: 'Calendario', icon: Calendar },
      { key: 'mas', label: 'Más', icon: MoreHorizontal },
    ]
  }
  return [
    { key: 'home', label: 'Inicio', icon: Home },
    { key: 'lista', label: isRecreador ? 'Mis Eventos' : 'Solicitudes', icon: ClipboardList },
    { key: 'calendario', label: isRecreador ? 'Mi Calendario' : 'Calendario', icon: Calendar },
    { key: 'mas', label: 'Más', icon: MoreHorizontal },
  ]
}

export default function MobileBottomNav({
  tab,
  setTab,
  isAdmin = false,
  isRecreador = false,
  isPromotor = false,
  isGestor = false,
  isJefeMercadeo = false,
  isCotizador = false,
  isSolicitanteArea = false,
}) {
  const items = itemsParaRol({
    isAdmin, isRecreador, isPromotor, isGestor, isJefeMercadeo, isCotizador, isSolicitanteArea,
  })

  return (
    <nav
      data-testid="mobile-bottom-nav"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--cf-border)] bg-[var(--cf-card)]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      aria-label="Navegación principal"
    >
      <div className="grid grid-cols-4">
        {items.map(({ key, label, icon: Icon }) => {
          const activo = key !== 'mas' && (tab === key || (key === 'lista' && tab === 'historial'))
          return (
            <button
              key={key}
              type="button"
              data-testid={`bottom-nav-${key}`}
              onClick={() => {
                if (key === 'mas') {
                  window.dispatchEvent(new Event('sidebar:open'))
                  return
                }
                setTab(key)
              }}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 min-h-[56px] text-[10px] font-semibold ${
                activo ? 'text-[#16A34A]' : 'text-[var(--cf-muted)]'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              {label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
