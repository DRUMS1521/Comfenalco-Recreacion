import { useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import useAuth from '../hooks/useAuth'
import ThemeToggler from './ui/ThemeToggler'
import HexagonPattern from './ui/HexagonPattern'
import NotificationBell from './NotificationBell'
import CambiarMiClaveModal from './CambiarMiClaveModal'
import { cambiarPasswordRequest } from '../services/auth'
import { notify } from '../utils/notify'
import logo from '../assets/logo-comfenalco.svg'
import { Home } from 'lucide-react'
import { etiquetaCargoUsuario } from '../utils/userDirectory'
import {
  buildSidebarGroups,
  findGroupIdForTab,
  focoEnCampoEditable,
  hayModalBloqueante,
  itemContieneTab,
  readGroupOpenState,
  resolveSidebarAccess,
  writeGroupOpenState,
} from './sidebarNav'

const RAIL_COLAPSADO = 72

function SidebarClock() {
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])
  const hora = now.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const fecha = now.toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' })
  return (
    <div className="mt-1.5">
      <p className="font-mono text-sm font-bold text-white leading-none whitespace-nowrap">{hora}</p>
      <p className="text-[11px] text-emerald-300/80 capitalize mt-0.5 whitespace-nowrap truncate">{fecha}</p>
    </div>
  )
}

function getInitials(name) {
  if (!name) return '?'
  return name.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()
}

function esMac() {
  if (typeof navigator === 'undefined') return false
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '')
}

const NAV_ICONS = {
  home: <Home className="w-5 h-5" aria-hidden="true" />,
  empresas: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
    </svg>
  ),
  resumen: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
    </svg>
  ),
  validacion: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
    </svg>
  ),
  inicio: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
    </svg>
  ),
  historial: (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ),
  lista: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
    </svg>
  ),
  calendario: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
    </svg>
  ),
  estadisticas: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
    </svg>
  ),
  usuarios: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
    </svg>
  ),
  'horas-extra': (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ),
  cotizaciones: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M9 12h6m-6 4h4M7 3h7l5 5v13a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1z" />
    </svg>
  ),
  'mcp-admin': (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
    </svg>
  ),
  'mcp-guia': (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M13 10V3L4 14h7v7l9-11h-7z" />
    </svg>
  ),
  viaticos: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m-4 6h16a1 1 0 011 1v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a1 1 0 011-1z" />
    </svg>
  ),
}

const ACCENT_DOT = {
  emerald: 'bg-[#22C55E] shadow-[0_0_8px_rgba(34,197,94,0.7)]',
  amber: 'bg-[#F59E0B] shadow-[0_0_8px_rgba(245,158,11,0.7)]',
  blue: 'bg-[#60A5FA] shadow-[0_0_8px_rgba(96,165,250,0.65)]',
  violet: 'bg-[#A78BFA] shadow-[0_0_8px_rgba(167,139,250,0.65)]',
}

const ACCENT_RGB = {
  emerald: [34, 197, 94],
  amber: [245, 158, 11],
  blue: [96, 165, 250],
  violet: [167, 139, 250],
}

function rgbDeAcento(accent) {
  return ACCENT_RGB[accent] || ACCENT_RGB.emerald
}

function RailTooltip({ tooltip }) {
  if (!tooltip) return null
  return createPortal(
    <div
      role="tooltip"
      data-sidebar-tooltip
      className="pointer-events-none fixed z-[80] -translate-y-1/2"
      style={{ top: tooltip.top, left: tooltip.left }}
    >
      <div className="relative rounded-lg border border-white/10 bg-[#0F172A] px-3 py-2 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.7)]">
        <span
          aria-hidden="true"
          className="absolute left-0 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border-b border-l border-white/10 bg-[#0F172A]"
        />
        <p className="text-sm font-semibold text-white whitespace-nowrap">{tooltip.label}</p>
        {tooltip.group && (
          <p className="text-[11px] text-slate-400 whitespace-nowrap mt-0.5">{tooltip.group}</p>
        )}
      </div>
    </div>,
    document.body,
  )
}

export default function Sidebar({
  tab,
  setTab,
  isAdmin,
  isRecreador,
  isPromotor,
  isGestor = false,
  isJefeMercadeo = false,
  isSuperAdmin,
  isCotizador,
  isSolicitanteArea = false,
  isCotizacionesRecreacion = false,
  badgeCount = 0,
  onNuevaSolicitud,
}) {
  const { user, logout, actualizarSesion } = useAuth()
  const [claveAbierta, setClaveAbierta] = useState(false)
  const [guardandoClave, setGuardandoClave] = useState(false)
  const navigate = useNavigate()
  const [abierto, setAbierto] = useState(false)
  const [railExpandido, setRailExpandido] = useState(false)
  const [gruposAbiertos, setGruposAbiertos] = useState(() =>
    readGroupOpenState(typeof localStorage !== 'undefined' ? localStorage : null),
  )
  const [submenusAbiertos, setSubmenusAbiertos] = useState(() => (
    tab === 'lista' || tab === 'historial' ? { lista: true } : {}
  ))
  const [tooltip, setTooltip] = useState(null)
  const [acentoHexRgb, setAcentoHexRgb] = useState(ACCENT_RGB.emerald)
  const [esEscritorio, setEsEscritorio] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true,
  )

  const flags = {
    isAdmin, isRecreador, isPromotor, isGestor, isJefeMercadeo, isSuperAdmin, isCotizador,
    isSolicitanteArea, isCotizacionesRecreacion,
  }
  const grupos = buildSidebarGroups(flags, badgeCount)
  const { puedeNuevaSolicitud } = resolveSidebarAccess(flags)
  const atajoNueva = esMac() ? '⌘N' : 'Ctrl+N'

  const soltarFocoSiEsPuntero = (e) => {
    if (e?.detail !== 0) e.currentTarget?.blur()
  }

  const ocultarTooltip = () => setTooltip(null)

  const mostrarTooltipSiColapsado = useCallback((e, label, group) => {
    if (!esEscritorio || railExpandido) {
      setTooltip(null)
      return
    }
    const rect = e.currentTarget.getBoundingClientRect()
    setTooltip({
      label,
      group,
      top: rect.top + rect.height / 2,
      left: RAIL_COLAPSADO + 10,
    })
  }, [esEscritorio, railExpandido])

  const contraerRailTrasClic = (e, tooltipInfo) => {
    soltarFocoSiEsPuntero(e)
    if (e?.detail !== 0) {
      setRailExpandido(false)
      if (tooltipInfo && esEscritorio) {
        const rect = e.currentTarget.getBoundingClientRect()
        setTooltip({
          ...tooltipInfo,
          top: rect.top + rect.height / 2,
          left: RAIL_COLAPSADO + 10,
        })
      } else {
        setTooltip(null)
      }
    }
  }

  const handleLogout = (e) => {
    contraerRailTrasClic(e, { label: 'Salir', group: 'Sesión' })
    logout()
    navigate('/login')
  }

  const irA = (key, e, tooltipInfo) => {
    contraerRailTrasClic(e, tooltipInfo)
    if (key === 'lista' || key === 'historial') {
      setSubmenusAbiertos((prev) => ({ ...prev, lista: true }))
    }
    setTab(key)
    setAbierto(false)
  }

  const alternarSubmenu = (key, e) => {
    e.stopPropagation()
    soltarFocoSiEsPuntero(e)
    setSubmenusAbiertos((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const nuevaSolicitud = (e) => {
    contraerRailTrasClic(e, { label: 'Nueva Solicitud', group: 'Acción rápida' })
    setAbierto(false)
    onNuevaSolicitud?.()
  }

  const alternarGrupo = (id, e) => {
    soltarFocoSiEsPuntero(e)
    setGruposAbiertos((prev) => {
      const next = { ...prev, [id]: !prev[id] }
      writeGroupOpenState(typeof localStorage !== 'undefined' ? localStorage : null, next)
      return next
    })
  }

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const sync = () => setEsEscritorio(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    const abrir = () => setAbierto(true)
    window.addEventListener('sidebar:open', abrir)
    return () => window.removeEventListener('sidebar:open', abrir)
  }, [])

  useEffect(() => {
    if (railExpandido || !esEscritorio) setTooltip(null)
  }, [railExpandido, esEscritorio])

  useEffect(() => {
    const groupId = findGroupIdForTab(grupos, tab)
    if (groupId) {
      setGruposAbiertos((prev) => {
        if (prev[groupId] !== false) return prev
        const next = { ...prev, [groupId]: true }
        writeGroupOpenState(typeof localStorage !== 'undefined' ? localStorage : null, next)
        return next
      })
    }
    if (tab === 'lista' || tab === 'historial') {
      setSubmenusAbiertos((prev) => (prev.lista ? prev : { ...prev, lista: true }))
    }
  }, [tab]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!abierto) return
    const previo = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const alPulsar = (e) => {
      if (e.key === 'Escape' && !hayModalBloqueante()) setAbierto(false)
    }
    window.addEventListener('keydown', alPulsar)
    return () => {
      document.body.style.overflow = previo
      window.removeEventListener('keydown', alPulsar)
    }
  }, [abierto])

  useEffect(() => {
    if (!puedeNuevaSolicitud) return undefined
    const alPulsar = (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'n') return
      if (e.repeat) return
      if (focoEnCampoEditable(e.target) || hayModalBloqueante()) return
      e.preventDefault()
      setAbierto(false)
      setRailExpandido(false)
      setTooltip(null)
      onNuevaSolicitud?.()
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [puedeNuevaSolicitud, onNuevaSolicitud])

  const railColapsadoEscritorio = esEscritorio && !railExpandido
  const nombreUsuario = user?.full_name || user?.username || ''
  const cargoUsuario = etiquetaCargoUsuario(user)

  return (
    <>
    <header
      data-testid="app-header-mobile"
      className="lg:hidden fixed top-0 inset-x-0 z-40 h-14 bg-[#0B1220] text-white
      flex items-center gap-1.5 px-2 border-b border-white/[0.08]"
    >
      <button
        type="button"
        onClick={() => setAbierto(true)}
        aria-label="Abrir menú de navegación"
        aria-expanded={abierto}
        className="w-11 h-11 shrink-0 flex items-center justify-center rounded-md text-slate-300
          hover:bg-white/10 hover:text-white transition-colors
          focus:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A]"
      >
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <img src={logo} alt="Comfenalco Tolima" className="w-7 h-7 bg-white rounded p-0.5 shrink-0 object-contain" />
        <div className="min-w-0 flex-1">
          <p
            className="truncate text-sm font-semibold leading-tight text-white"
            data-testid="header-user-name"
            title={nombreUsuario}
          >
            {nombreUsuario}
          </p>
          <p
            className="truncate text-[11px] leading-tight text-slate-300"
            data-testid="header-user-cargo"
            title={cargoUsuario}
          >
            {cargoUsuario}
          </p>
        </div>
      </div>
      <NotificationBell variant="mobile" />
      <ThemeToggler className="shrink-0" />
      <div
        className="w-9 h-9 rounded-full bg-[#1A6B3A] flex items-center justify-center shrink-0
        text-white font-bold text-xs ring-1 ring-[#16A34A]/40"
        title={nombreUsuario}
        aria-label={nombreUsuario}
      >
        {getInitials(nombreUsuario)}
      </div>
    </header>

    {abierto && (
      <div
        onClick={() => setAbierto(false)}
        aria-hidden="true"
        className="lg:hidden fixed inset-0 z-40 bg-[#0B1220]/70"
      />
    )}

    <aside
      data-sidebar
      data-expandido={railExpandido ? 'true' : undefined}
      onMouseEnter={() => setRailExpandido(true)}
      onMouseLeave={() => {
        setRailExpandido(false)
        ocultarTooltip()
        setAcentoHexRgb(ACCENT_RGB.emerald)
      }}
      className={`group fixed left-0 top-0 h-screen z-50 flex flex-col w-[272px]
        overflow-hidden bg-[#0B1220] border-r border-white/[0.08] shadow-[10px_0_30px_-12px_rgba(0,0,0,0.55)]
        transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]
        ${abierto ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
        lg:transition-[clip-path]
        lg:[clip-path:inset(0_200px_0_0)]
        motion-reduce:transition-none`}
      aria-hidden={!abierto ? undefined : false}>

      <div
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
        aria-hidden="true"
        data-testid="sidebar-hex-layer"
      >
        <HexagonPattern
          interactive
          layout="fill"
          scale={0.84}
          intensity={0.92}
          baseOpacity={0}
          showBaseGrid={false}
          glowOpacity={0.68}
          accentRgb={acentoHexRgb}
        />
      </div>

      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
      <div
        className="flex items-center gap-3 px-3.5 py-3 lg:py-3 border-b border-white/[0.08] shrink-0"
        onMouseEnter={() => setAcentoHexRgb(ACCENT_RGB.emerald)}
      >
        <div className="w-10 h-10 bg-white rounded-md flex items-center justify-center shrink-0 p-1">
          <img src={logo} alt="Comfenalco Tolima" className="w-full h-full object-contain" />
        </div>
        <div className="opacity-100 lg:opacity-0 sidebar-label transition-opacity duration-200 lg:delay-75 whitespace-nowrap overflow-hidden">
          <p className="text-white font-bold text-sm leading-tight">Comfenalco</p>
          <p className="text-slate-400 text-[11px]">Servicios de Recreación</p>
        </div>
      </div>

      <div
        className="flex items-center gap-3 px-3.5 py-3 border-b border-white/[0.08] shrink-0"
        onMouseEnter={() => setAcentoHexRgb(ACCENT_RGB.emerald)}
      >
        <div className="w-10 h-10 bg-[#1A6B3A] rounded-full flex items-center justify-center shrink-0
          text-white font-bold text-sm ring-1 ring-[#16A34A]/40">
          {getInitials(user?.full_name || user?.username)}
        </div>
        <div className="opacity-100 lg:opacity-0 sidebar-label transition-opacity duration-200 lg:delay-75 whitespace-nowrap overflow-hidden min-w-0">
          <p className="text-white font-semibold text-sm truncate leading-tight" title={nombreUsuario}>
            {nombreUsuario}
          </p>
          <p className="text-slate-300 text-[11px] truncate leading-tight mt-0.5" title={cargoUsuario}>
            {cargoUsuario}
          </p>
          <SidebarClock />
        </div>
      </div>

      {puedeNuevaSolicitud && (
        <div
          className="sidebar-cta-wrap px-2.5 pt-2.5 shrink-0"
          onMouseEnter={() => setAcentoHexRgb(ACCENT_RGB.emerald)}
        >
          <button
            type="button"
            data-sidebar-cta
            aria-label="Nueva Solicitud"
            onClick={nuevaSolicitud}
            onMouseEnter={(e) => mostrarTooltipSiColapsado(e, 'Nueva Solicitud', 'Acción rápida')}
            onMouseLeave={ocultarTooltip}
            className="sidebar-cta w-full flex items-center justify-center lg:justify-start gap-2.5
              rounded-xl bg-[#16A34A] text-white font-semibold text-sm overflow-hidden
              shadow-[0_8px_20px_-10px_rgba(22,163,74,0.9)]
              hover:bg-[#1A6B3A] hover:shadow-[0_10px_24px_-8px_rgba(34,197,94,0.85)]
              hover:-translate-y-px
              transition-all duration-200
              focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22C55E]/80
              h-11 lg:h-10 px-3"
          >
            <span className="sidebar-cta-icon w-6 h-6 shrink-0 flex items-center justify-center text-white">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.4} d="M12 4v16m8-8H4" />
              </svg>
            </span>
            <span className="whitespace-nowrap opacity-100 lg:opacity-0 sidebar-label transition-opacity duration-200 lg:delay-75 flex-1 text-left">
              Nueva Solicitud
            </span>
            <kbd className="hidden lg:inline-flex sidebar-label opacity-100 lg:opacity-0 transition-opacity duration-200 lg:delay-75
              items-center rounded-md border border-white/20 bg-black/15 px-1.5 py-0.5
              text-[10px] font-semibold tracking-wide text-white/90">
              {atajoNueva}
            </kbd>
          </button>
        </div>
      )}

      <nav className="sidebar-nav flex-1 min-h-0 px-2 py-2 overflow-y-auto overflow-x-hidden scroll-area-sidebar">
        {grupos.map((grupo, indice) => {
          const abiertoGrupo = gruposAbiertos[grupo.id] !== false
          const contieneActivo = grupo.items.some((entrada) => itemContieneTab(entrada, tab))
          return (
            <div
              key={grupo.id}
              className={indice > 0 ? 'mt-2' : ''}
              data-sidebar-group={grupo.id}
              data-sidebar-accent={grupo.accent}
              onMouseEnter={() => setAcentoHexRgb(rgbDeAcento(grupo.accent))}
            >
              <button
                type="button"
                data-sidebar-group-toggle={grupo.id}
                aria-expanded={abiertoGrupo}
                onClick={(e) => alternarGrupo(grupo.id, e)}
                className="sidebar-group-toggle flex w-full items-center gap-2 px-2 py-1.5 lg:py-1 rounded-md
                  text-left hover:bg-white/[0.04] transition-colors duration-150
                  focus:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A]/70"
              >
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${ACCENT_DOT[grupo.accent]}`} />
                <span className="sidebar-label opacity-100 lg:opacity-0 transition-opacity duration-200 lg:delay-75
                  text-[10px] font-bold tracking-[0.14em] text-slate-400 flex-1 whitespace-nowrap">
                  {grupo.label}
                </span>
                <span className="sidebar-label opacity-100 lg:opacity-0 transition-opacity duration-200 lg:delay-75
                  text-[10px] font-semibold text-slate-500 tabular-nums">
                  {grupo.items.length}
                </span>
                {!abiertoGrupo && contieneActivo && (
                  <span className={`sidebar-label opacity-100 lg:opacity-0 w-1.5 h-1.5 rounded-full ${ACCENT_DOT[grupo.accent]}`} />
                )}
                <svg
                  className={`sidebar-label opacity-100 lg:opacity-0 w-3.5 h-3.5 text-slate-500 transition-transform duration-200 ${
                    abiertoGrupo ? 'rotate-0' : '-rotate-90'
                  }`}
                  fill="none" stroke="currentColor" viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {/* En el rail colapsado se ven todos los iconos; el acordeón aplica al expandir y en móvil. */}
              <div
                className={`grid transition-[grid-template-rows] duration-200 ease-out ${
                  abiertoGrupo || railColapsadoEscritorio ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                }`}
              >
                <div className="overflow-hidden space-y-0.5 pt-0.5">
                  {grupo.items.map(({ key, label, badge, live, children }) => {
                    const hijos = children || []
                    const tieneSubmenu = hijos.length > 0
                    const hijoActivo = hijos.some((hijo) => hijo.key === tab)
                    const activo = tab === key
                    const ramaActiva = hijoActivo
                    const submenuAbierto = tieneSubmenu && Boolean(submenusAbiertos[key]) && !railColapsadoEscritorio
                    const activoVisual = activo || (ramaActiva && railColapsadoEscritorio)
                    return (
                      <div key={key} data-sidebar-branch={tieneSubmenu ? key : undefined}>
                        <div className={`sidebar-item-row relative flex items-stretch ${
                          ramaActiva && !railColapsadoEscritorio ? 'rounded-lg bg-[#16A34A]/[0.06]' : ''
                        }`}>
                          <button
                            type="button"
                            data-sidebar-item={key}
                            aria-label={label}
                            aria-current={activo ? 'page' : undefined}
                            aria-expanded={tieneSubmenu ? Boolean(submenusAbiertos[key]) : undefined}
                            onClick={(e) => irA(key, e, { label, group: grupo.label })}
                            onMouseEnter={(e) => mostrarTooltipSiColapsado(e, label, grupo.label)}
                            onMouseLeave={ocultarTooltip}
                            className={`sidebar-item relative min-w-0 flex-1 flex items-center gap-3 px-2 py-2 rounded-lg
                              transition-all duration-150
                              focus:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A]/70 ${
                              activoVisual
                                ? 'bg-[#16A34A]/15 text-white font-bold border border-[#22C55E]/35 shadow-[inset_3px_0_0_#22C55E,0_0_16px_rgba(34,197,94,0.18)]'
                                : ramaActiva
                                  ? 'border border-[#22C55E]/20 text-white bg-transparent shadow-[inset_3px_0_0_rgba(34,197,94,0.55)]'
                                  : 'border border-transparent text-slate-300 hover:bg-white/[0.06] hover:text-white'
                            }`}
                          >
                            <div className="relative w-6 h-6 shrink-0 flex items-center justify-center sidebar-item-icon transition-transform duration-150">
                              {NAV_ICONS[key]}
                              {live && (
                                <span className="lg:hidden absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#22C55E] shadow-[0_0_8px_rgba(34,197,94,0.9)]" />
                              )}
                              {live && railColapsadoEscritorio && (
                                <span className="hidden lg:block absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#22C55E] shadow-[0_0_8px_rgba(34,197,94,0.9)]" />
                              )}
                              {badge && railColapsadoEscritorio && (
                                <span className="hidden lg:flex absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full
                                  bg-[#16A34A] text-white text-[9px] font-bold items-center justify-center">
                                  {badge > 99 ? '99+' : badge}
                                </span>
                              )}
                            </div>
                            <span className={`text-sm whitespace-nowrap opacity-100 lg:opacity-0 sidebar-label transition-opacity duration-200 lg:delay-75 flex-1 min-w-0 text-left ${
                              activoVisual || ramaActiva ? 'font-bold text-white' : 'font-medium'
                            }`}>
                              {label}
                            </span>
                            {live && (
                              <span className="sidebar-label opacity-100 lg:opacity-0 transition-opacity duration-200 lg:delay-75
                                shrink-0 inline-flex items-center gap-1 rounded-full border border-[#22C55E]/30 bg-[#16A34A]/15
                                px-1.5 py-0.5 text-[10px] font-semibold text-[#86EFAC]">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E] animate-pulse" />
                                Activo
                              </span>
                            )}
                            {badge && (
                              <span className="shrink-0 min-w-[1.35rem] h-5 px-1.5 rounded-full
                                bg-[#16A34A] text-white text-[10px] font-bold
                                flex items-center justify-center
                                opacity-100 lg:opacity-0 sidebar-label transition-opacity duration-200 lg:delay-75">
                                {badge}
                              </span>
                            )}
                          </button>
                          {tieneSubmenu && (
                            <button
                              type="button"
                              data-sidebar-submenu-toggle={key}
                              aria-label={submenusAbiertos[key] ? `Ocultar submenú de ${label}` : `Mostrar submenú de ${label}`}
                              aria-expanded={Boolean(submenusAbiertos[key])}
                              onClick={(e) => alternarSubmenu(key, e)}
                              className="sidebar-submenu-toggle sidebar-label opacity-100 lg:opacity-0 shrink-0 w-8
                                flex items-center justify-center rounded-lg text-slate-400
                                hover:bg-white/[0.06] hover:text-white transition-colors duration-150
                                focus:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A]/70"
                            >
                              <svg
                                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                  submenusAbiertos[key] ? 'rotate-0' : '-rotate-90'
                                }`}
                                fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"
                              >
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                              </svg>
                            </button>
                          )}
                        </div>
                        {submenuAbierto && (
                          <div
                            className="sidebar-submenu relative ml-3.5 mt-0.5 mb-0.5 pl-3"
                            data-sidebar-submenu={key}
                          >
                            <span
                              aria-hidden="true"
                              className="absolute left-1.5 top-1 bottom-1 w-px bg-white/15"
                            />
                            {hijos.map((hijo) => {
                              const hijoSeleccionado = tab === hijo.key
                              return (
                                <button
                                  type="button"
                                  key={hijo.key}
                                  data-sidebar-item={hijo.key}
                                  aria-label={hijo.label}
                                  aria-current={hijoSeleccionado ? 'page' : undefined}
                                  onClick={(e) => irA(hijo.key, e, { label: hijo.label, group: label })}
                                  className={`sidebar-subitem relative w-full flex items-center gap-2 px-2 py-1.5 rounded-md
                                    transition-all duration-150
                                    focus:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A]/70 ${
                                    hijoSeleccionado
                                      ? 'bg-[#16A34A]/15 text-white font-semibold border border-[#22C55E]/35 shadow-[inset_2px_0_0_#22C55E]'
                                      : 'border border-transparent text-slate-400 hover:bg-white/[0.06] hover:text-white'
                                  }`}
                                >
                                  <span className="w-4 h-4 shrink-0 flex items-center justify-center text-current">
                                    {NAV_ICONS[hijo.key]}
                                  </span>
                                  <span className={`text-[12.5px] whitespace-nowrap ${
                                    hijoSeleccionado ? 'font-semibold text-white' : 'font-medium'
                                  }`}>
                                    {hijo.label}
                                  </span>
                                </button>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )
        })}
      </nav>

      <div
        className="px-2 py-2.5 border-t border-white/[0.08] shrink-0 bg-[#0B1220]/80 relative z-10"
        onMouseEnter={() => setAcentoHexRgb(ACCENT_RGB.emerald)}
      >
        <button
          type="button"
          data-sidebar-cambiar-clave
          aria-label="Cambiar mi clave"
          onClick={(e) => {
            contraerRailTrasClic(e, { label: 'Cambiar mi clave', group: 'Sesión' })
            setClaveAbierta(true)
          }}
          onMouseEnter={(e) => mostrarTooltipSiColapsado(e, 'Cambiar mi clave', 'Sesión')}
          onMouseLeave={ocultarTooltip}
          className="sidebar-item w-full flex items-center gap-3 px-2 py-2.5 rounded-lg border border-transparent
            text-slate-400 hover:bg-white/[0.06] hover:text-white transition-all duration-150"
        >
          <div className="w-6 h-6 shrink-0 flex items-center justify-center sidebar-item-icon">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <span className="text-sm font-medium whitespace-nowrap opacity-100 lg:opacity-0 sidebar-label transition-opacity duration-200 lg:delay-75">
            Cambiar mi clave
          </span>
        </button>
        <button
          type="button"
          data-sidebar-logout
          aria-label="Salir"
          onClick={handleLogout}
          onMouseEnter={(e) => mostrarTooltipSiColapsado(e, 'Salir', 'Sesión')}
          onMouseLeave={ocultarTooltip}
          className="sidebar-item w-full flex items-center gap-3 px-2 py-2.5 rounded-lg border border-transparent
            text-slate-400 hover:bg-red-900/20 hover:text-red-400 transition-all duration-150"
        >
          <div className="w-6 h-6 shrink-0 flex items-center justify-center sidebar-item-icon transition-transform duration-150">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
          </div>
          <span className="text-sm font-medium whitespace-nowrap opacity-100 lg:opacity-0 sidebar-label transition-opacity duration-200 lg:delay-75">
            Salir
          </span>
        </button>
      </div>
      </div>
    </aside>
    <RailTooltip tooltip={esEscritorio && !railExpandido ? tooltip : null} />
    {claveAbierta && (
      <CambiarMiClaveModal
        saving={guardandoClave}
        onClose={() => setClaveAbierta(false)}
        onSave={async ({ password_actual, password_nueva }) => {
          setGuardandoClave(true)
          try {
            const { data } = await cambiarPasswordRequest(password_actual, password_nueva)
            actualizarSesion({ ...user, ...data })
            notify.success('Contraseña actualizada')
            setClaveAbierta(false)
          } catch (err) {
            notify.apiError(err, 'No se pudo actualizar la contraseña')
          } finally {
            setGuardandoClave(false)
          }
        }}
      />
    )}
    </>
  )
}
