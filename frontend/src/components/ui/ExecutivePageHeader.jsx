import HexagonPattern from './HexagonPattern'
import useAuth from '../../hooks/useAuth'

export function saludoSegunHora(fecha = new Date()) {
  const h = fecha.getHours()
  if (h < 12) return 'Buenos días'
  if (h < 18) return 'Buenas tardes'
  return 'Buenas noches'
}

export function primerNombre(user) {
  return user?.full_name?.split(' ')[0] || user?.username || ''
}

export default function ExecutivePageHeader({
  title,
  subtitle,
  greeting,
  showGreeting = true,
  kicker,
  actions,
  children,
  overlap = true,
  maxWidthClass = 'max-w-[1600px]',
  titleAddon,
}) {
  const { user } = useAuth()
  const nombre = primerNombre(user)
  const saludo = greeting || saludoSegunHora()
  const padding = overlap
    ? 'pt-4 pb-12 sm:pt-6 sm:pb-16'
    : 'py-5 sm:py-7'

  return (
    <header
      className={`relative overflow-hidden text-white px-3 sm:px-6 ${padding}`}
      style={{ backgroundColor: '#0B1220' }}
      data-testid="executive-page-header"
    >
      <HexagonPattern interactive />
      <div className={`relative z-10 ${maxWidthClass} mx-auto`}>
        <div className="flex flex-col gap-3 sm:gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            {kicker && (
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-300/90">
                {kicker}
              </p>
            )}
            {showGreeting && (
              <p className="text-xs sm:text-sm text-slate-300" data-testid="executive-header-greeting">
                {saludo}{nombre ? `, ${nombre}` : ''}
              </p>
            )}
            <div className={`flex flex-wrap items-center gap-1.5 sm:gap-2 ${showGreeting || kicker ? 'mt-0.5 sm:mt-1' : ''}`}>
              <h1 className="text-xl sm:text-3xl font-bold tracking-tight">{title}</h1>
              {titleAddon}
            </div>
            {subtitle && (
              <p className="text-[11px] sm:text-xs text-slate-400 mt-1 sm:mt-2 max-w-xl">
                {subtitle}
              </p>
            )}
          </div>
          {actions && (
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 self-start" data-testid="executive-header-actions">
              {actions}
            </div>
          )}
        </div>
        {children && (
          <div className="mt-3 sm:mt-5">
            {children}
          </div>
        )}
      </div>
    </header>
  )
}
