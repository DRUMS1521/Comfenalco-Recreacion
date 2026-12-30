import { useMemo } from 'react'
import ModalOverlay from './ui/ModalOverlay'

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

const PANEL_OSCURO = {
  backgroundColor: '#0B1526',
  backgroundImage: `
    radial-gradient(ellipse 90% 70% at 12% 8%, rgba(22,163,74,0.28), transparent 58%),
    radial-gradient(ellipse 80% 60% at 90% 100%, rgba(15,58,38,0.85), transparent 55%),
    linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)
  `,
  backgroundSize: 'auto, auto, 28px 28px, 28px 28px',
}

function getInitials(name) {
  if (!name) return '?'
  return name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
}

function greeting() {
  const h = new Date().getHours()
  if (h < 12) return 'Buenos días,'
  if (h < 18) return 'Buenas tardes,'
  return 'Buenas noches,'
}

function toYMD(d) {
  return d.toISOString().split('T')[0]
}

function fechaLarga(d = new Date()) {
  return `${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]} · ${d.getFullYear()}`
}

function rolEtiqueta(user) {
  if (user?.is_super_admin) return 'SUPER ADMINISTRADOR'
  if (user?.cargo) return String(user.cargo).toUpperCase()
  if (user?.is_admin) return 'ADMINISTRADOR'
  if (user?.is_recreador) return 'RECREADOR'
  if (user?.is_promotor) return 'PROMOTOR'
  return 'USUARIO'
}

function plural(n, singular, pluralForm) {
  return n === 1 ? singular : pluralForm
}

function IconClose({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
    </svg>
  )
}

function IconCalendar({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
    </svg>
  )
}

function IconClipboard({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
    </svg>
  )
}

function IconRefresh({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
    </svg>
  )
}

function IconCheck({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
    </svg>
  )
}

function IconClock({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  )
}

function CloseButton({ onClick, tone = 'light' }) {
  const cls = tone === 'dark'
    ? 'text-white/80 hover:text-white hover:bg-white/10'
    : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Cerrar"
      className={`shrink-0 w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${cls}`}
    >
      <IconClose />
    </button>
  )
}

function KpiCard({ tone, icon, value, label, actionLabel, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`welcome-kpi-card welcome-kpi-card--${tone} text-white`}
    >
      <div className="welcome-kpi-icon bg-white/20 text-white">
        {icon}
      </div>
      <p className="welcome-kpi-value text-white">{value}</p>
      <p className="welcome-kpi-label text-white">
        {label}
      </p>
      <p className="welcome-kpi-action text-white">{actionLabel}</p>
    </button>
  )
}

function AttentionPill({ count }) {
  const alDia = count === 0
  return (
    <div className="bg-white/5 border border-white/10 rounded-2xl px-3.5 py-3 flex items-start gap-2.5">
      <span
        className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${alDia ? 'bg-emerald-400' : 'bg-amber-400'}`}
        style={alDia ? undefined : { animation: 'welcomePulse 1.6s ease-in-out infinite' }}
        aria-hidden="true"
      />
      <p className={`text-sm leading-snug ${alDia ? 'text-emerald-300 font-medium' : 'text-slate-200'}`}>
        {alDia
          ? 'Todo al día hoy'
          : `${count} ${plural(count, 'elemento requiere', 'elementos requieren')} tu atención hoy`}
      </p>
    </div>
  )
}

function AvatarInicial({ iniciales, size = 'md' }) {
  const dim = size === 'lg' ? 'w-14 h-14 text-lg' : 'w-12 h-12 text-base'
  const glow = size === 'lg'
    ? '0 0 28px rgba(34,197,94,0.42)'
    : '0 0 22px rgba(34,197,94,0.38)'
  return (
    <div
      className={`${dim} rounded-2xl flex items-center justify-center shrink-0 text-white font-bold`}
      style={{
        background: 'linear-gradient(135deg, #22C55E 0%, #1A6B3A 100%)',
        boxShadow: glow,
      }}
    >
      {iniciales}
    </div>
  )
}

function resumenEstaEnCero(kpis, programadas) {
  const kpisEnCero = kpis.every((kpi) => Number(kpi.value) === 0)
  return kpisEnCero && Number(programadas || 0) === 0
}

export default function WelcomeModal({ user, solicitudes = [], resumen, onClose, onNavigate }) {
  const isAdmin = user?.is_admin
  const isRecreador = user?.is_recreador
  const isPromotor = user?.is_promotor

  const data = useMemo(() => {
    const ahora = new Date()
    const hoy = toYMD(ahora)
    const ahoraHHMM = `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`
    const lista = Array.isArray(solicitudes) ? solicitudes : []

    if (isAdmin) {
      const porEstado = resumen?.por_estado || {}
      const pendientes = porEstado.pendiente ?? resumen?.pendientes ?? lista.filter((s) => s.estado === 'pendiente').length
      const porCorregir = porEstado['por corregir'] ?? lista.filter((s) => s.estado === 'por corregir').length
      const programadas = porEstado.programado ?? resumen?.programadas ?? lista.filter((s) => s.estado === 'programado').length
      return {
        pendientes,
        porCorregir,
        programadas,
        atencion: pendientes + porCorregir,
      }
    }

    if (isRecreador) {
      const porFinalizar = lista.filter((s) => {
        if (s.estado !== 'programado') return false
        const fin = new Date(`${s.fecha_evento}T${s.hora_fin}:00`)
        return ahora > fin
      })
      const hoyPendientes = lista.filter((s) =>
        s.estado === 'programado' &&
        s.fecha_evento === hoy &&
        s.hora_inicio >= ahoraHHMM
      )
      const programadas = lista.filter((s) => s.estado === 'programado').length
      return {
        porFinalizar: porFinalizar.length,
        hoyPendientes: hoyPendientes.length,
        primeraPorFinalizar: porFinalizar[0] || null,
        programadas,
        atencion: porFinalizar.length + hoyPendientes.length,
      }
    }

    if (isPromotor) {
      const pendientes = lista.filter((s) => s.estado === 'pendiente').length
      const porCorregir = lista.filter((s) => s.estado === 'por corregir').length
      const programadas = lista.filter((s) => s.estado === 'programado').length
      return { pendientes, porCorregir, programadas, atencion: porCorregir }
    }

    return { programadas: 0, atencion: 0 }
  }, [solicitudes, resumen, isAdmin, isRecreador, isPromotor])

  const nombreCorto = user?.full_name?.split(' ')[0] || user?.username || ''
  const iniciales = getInitials(user?.full_name || user?.username)
  const rol = rolEtiqueta(user)
  const fecha = fechaLarga()

  const irA = (destino, extra) => {
    if (onNavigate) onNavigate(destino, extra)
    else onClose?.()
  }

  const kpis = (() => {
    if (isAdmin) {
      return [
        {
          key: 'pendiente',
          tone: 'amber',
          icon: <IconClipboard />,
          value: data.pendientes,
          label: `${data.pendientes} ${plural(data.pendientes, 'Pendiente de revisar', 'Pendientes de revisar')}`,
          actionLabel: 'Revisar →',
          destino: 'pendiente',
        },
        {
          key: 'por-corregir',
          tone: 'coral',
          icon: <IconRefresh />,
          value: data.porCorregir,
          label: `${data.porCorregir} ${plural(data.porCorregir, 'Devuelta para corregir', 'Devueltas para corregir')}`,
          actionLabel: 'Corregir →',
          destino: 'por corregir',
        },
      ]
    }

    if (isRecreador) {
      return [
        {
          key: 'finalizar',
          tone: 'amber',
          icon: <IconCheck />,
          value: data.porFinalizar,
          label: `${data.porFinalizar} ${plural(data.porFinalizar, 'Lista para finalizar', 'Listas para finalizar')}`,
          actionLabel: 'Finalizar →',
          destino: 'finalizar',
          extra: data.primeraPorFinalizar,
        },
        {
          key: 'hoy',
          tone: 'coral',
          icon: <IconClock />,
          value: data.hoyPendientes,
          label: `${data.hoyPendientes} ${plural(data.hoyPendientes, 'Actividad de hoy por venir', 'Actividades de hoy por venir')}`,
          actionLabel: 'Ver hoy →',
          destino: 'hoy',
        },
      ]
    }

    if (isPromotor) {
      return [
        {
          key: 'pendiente',
          tone: 'amber',
          icon: <IconClipboard />,
          value: data.pendientes,
          label: `${data.pendientes} ${plural(data.pendientes, 'Pendiente de revisión', 'Pendientes de revisión')}`,
          actionLabel: 'Revisar →',
          destino: 'pendiente',
        },
        {
          key: 'por-corregir',
          tone: 'coral',
          icon: <IconRefresh />,
          value: data.porCorregir,
          label: `${data.porCorregir} ${plural(data.porCorregir, 'Devuelta para corregir', 'Devueltas para corregir')}`,
          actionLabel: 'Corregir →',
          destino: 'por corregir',
        },
      ]
    }

    return []
  })()

  const compacto = resumenEstaEnCero(kpis, data.programadas)

  return (
    <ModalOverlay
      onClose={onClose}
      labelledBy="welcome-modal-title"
      className="!bg-slate-950/70 backdrop-blur-md"
    >
      {({ requestClose }) => (
        compacto ? (
          <div
            data-testid="welcome-modal"
            data-compact="true"
            style={{ animation: 'welcomeIn .4s cubic-bezier(.22,1,.36,1)', ...PANEL_OSCURO }}
            className="welcome-modal-panel welcome-modal-panel--compact relative w-full max-w-[400px] rounded-[24px] overflow-hidden shadow-2xl text-white max-h-[calc(100dvh-1rem)]"
          >
            <div className="absolute top-3.5 right-3.5 z-10">
              <CloseButton onClick={requestClose} tone="dark" />
            </div>
            <div className="px-6 pt-7 pb-6">
              <AvatarInicial iniciales={iniciales} size="lg" />
              <p className="text-slate-300 text-sm mt-5">{greeting()}</p>
              <h2
                id="welcome-modal-title"
                className="text-white text-3xl font-extrabold tracking-tight leading-tight mt-1 truncate"
              >
                {nombreCorto}
              </h2>
              <span className="inline-flex self-start items-center gap-1.5 mt-3 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wide text-emerald-300 bg-emerald-500/15 border border-emerald-400/25">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34D399]" />
                {rol}
              </span>
              <p className="mt-4 flex items-center gap-2 text-sm text-slate-300">
                <IconCalendar className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="min-w-0">{fecha}</span>
              </p>
              <div className="mt-5">
                <AttentionPill count={0} />
              </div>
              <button
                type="button"
                onClick={requestClose}
                className="mt-5 w-full bg-[#1A6B3A] hover:bg-[#155930] text-white font-semibold rounded-xl py-3.5 shadow-md transition-colors"
              >
                Continuar al panel →
              </button>
            </div>
          </div>
        ) : (
        <div
          data-testid="welcome-modal"
          data-compact="false"
          style={{ animation: 'welcomeIn .4s cubic-bezier(.22,1,.36,1)' }}
          className="welcome-modal-panel w-full max-w-[740px] rounded-[24px] overflow-hidden shadow-2xl bg-white max-h-[calc(100dvh-1rem)] flex flex-col sm:flex-row"
        >
          {/* Panel izquierdo / cabecera móvil */}
          <aside
            className="relative sm:w-[41%] shrink-0 text-white overflow-hidden"
            style={PANEL_OSCURO}
          >
            {/* Móvil: cabecera compacta */}
            <div className="sm:hidden px-4 pt-4 pb-3.5">
              <div className="flex items-start gap-3">
                <AvatarInicial iniciales={iniciales} />
                <div className="flex-1 min-w-0 pt-0.5">
                  <p className="text-slate-300 text-sm leading-none">{greeting()}</p>
                  <p className="text-white text-2xl font-extrabold tracking-tight leading-tight mt-1 truncate">
                    {nombreCorto}
                  </p>
                  <span className="inline-flex items-center gap-1.5 mt-2 px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide text-emerald-300 bg-emerald-500/15 border border-emerald-400/25">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34D399]" />
                    {rol}
                  </span>
                </div>
                <CloseButton onClick={requestClose} tone="dark" />
              </div>
              <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-300">
                <IconCalendar className="w-3.5 h-3.5 text-emerald-400" />
                {fecha}
              </p>
              <div className="mt-2.5">
                <AttentionPill count={data.atencion || 0} />
              </div>
            </div>

            {/* Escritorio: panel completo */}
            <div className="hidden sm:flex h-full flex-col px-6 py-7 min-h-[460px]">
              <AvatarInicial iniciales={iniciales} size="lg" />
              <p className="text-slate-300 text-sm mt-5">{greeting()}</p>
              <p className="text-white text-3xl font-extrabold tracking-tight leading-tight mt-1">
                {nombreCorto}
              </p>
              <span className="inline-flex self-start items-center gap-1.5 mt-3 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wide text-emerald-300 bg-emerald-500/15 border border-emerald-400/25">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34D399]" />
                {rol}
              </span>
              <p className="mt-4 flex items-center gap-2 text-sm text-slate-300">
                <IconCalendar className="w-4 h-4 text-emerald-400" />
                {fecha}
              </p>
              <div className="mt-auto pt-8">
                <AttentionPill count={data.atencion || 0} />
              </div>
            </div>
          </aside>

          {/* Panel derecho */}
          <section className="flex-1 bg-white p-4 sm:p-7 flex flex-col min-w-0">
            <div className="flex items-start justify-between gap-3 mb-4 sm:mb-5">
              <h2 id="welcome-modal-title" className="text-xl font-bold text-slate-900">
                Tu resumen de hoy
              </h2>
              <div className="hidden sm:block">
                <CloseButton onClick={requestClose} />
              </div>
            </div>

            {kpis.length > 0 && (
              <div className="grid grid-cols-2 gap-3.5">
                {kpis.map((kpi) => (
                  <KpiCard
                    key={kpi.key}
                    tone={kpi.tone}
                    icon={kpi.icon}
                    value={kpi.value}
                    label={kpi.label}
                    actionLabel={kpi.actionLabel}
                    onClick={() => irA(kpi.destino, kpi.extra)}
                  />
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => irA('programado')}
              className="mt-3.5 rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between gap-3 hover:border-slate-300 hover:bg-slate-50 transition-colors"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-emerald-50 text-[#1A6B3A] flex items-center justify-center shrink-0">
                  <IconCalendar />
                </span>
                <span className="text-sm font-medium text-slate-700 truncate">Programadas activas</span>
              </span>
              <span className="flex items-center gap-2 shrink-0">
                <span className="text-lg font-bold" style={{ color: '#1A6B3A' }}>{data.programadas || 0}</span>
                <span className="text-slate-400" aria-hidden="true">→</span>
              </span>
            </button>

            <button
              type="button"
              onClick={requestClose}
              className="mt-4 sm:mt-5 w-full bg-[#1A6B3A] hover:bg-[#155930] text-white font-semibold rounded-xl py-3.5 shadow-md transition-colors"
            >
              Continuar al panel →
            </button>
          </section>
        </div>
        )
      )}
    </ModalOverlay>
  )
}
