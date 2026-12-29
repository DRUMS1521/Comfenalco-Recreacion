import { vistasPermitidas } from '../navigation/vistaUrl.js'

export const POLL_MS = 15000
export const TOAST_MS = 5000
export const MAX_TOASTS = 2

const VISTAS_ESPECIALES = new Set(['cotizaciones', 'horas-extra'])

const ACENTOS = {
  nueva_solicitud: 'verde',
  asignacion: 'verde',
  reasignacion: 'ambar',
  cambio_horario: 'ambar',
  reprogramacion: 'ambar',
  cancelacion: 'coral',
  devuelta: 'coral',
  corregida: 'verde',
  finalizada: 'azul',
  horas_extra: 'ambar',
  cotizacion: 'azul',
  desasignacion: 'coral',
}

export function acentoDeTipo(tipo) {
  return ACENTOS[tipo] || 'azul'
}

export function tiempoRelativo(iso, ahora = Date.now()) {
  if (!iso) return ''
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return ''
  const delta = Math.max(0, ahora - t)
  const min = Math.floor(delta / 60000)
  if (min < 1) return 'Hace un momento'
  if (min < 60) return `Hace ${min} min`
  const horas = Math.floor(min / 60)
  if (horas < 24) return `Hace ${horas} h`
  const dias = Math.floor(horas / 24)
  if (dias === 1) return 'Ayer'
  if (dias < 7) return `Hace ${dias} días`
  return new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })
}

export function recortarResumen(texto, max = 110) {
  const limpio = String(texto || '').replace(/\s+/g, ' ').trim()
  if (limpio.length <= max) return limpio
  return `${limpio.slice(0, max - 1).trim()}…`
}

export function solicitudIdDesdeNotificacion(notif) {
  if (!notif) return ''
  if (notif.solicitud_id != null && /^\d+$/.test(String(notif.solicitud_id))) {
    return String(notif.solicitud_id)
  }
  const destino = String(notif.url_destino || '')
  const query = destino.includes('?') ? destino.slice(destino.indexOf('?') + 1) : ''
  const sid = new URLSearchParams(query).get('solicitud')
  return sid && /^\d+$/.test(sid) ? sid : ''
}

export function vistaSolicitudesDeRol(user) {
  if (!user) return ''
  const permitidas = vistasPermitidas(user)
  if (permitidas.includes('lista')) return 'lista'
  if (permitidas.includes('validacion')) return 'validacion'
  if (permitidas.includes('inicio')) return 'inicio'
  return 'home'
}

function parseDestino(destino) {
  const raw = String(destino || '/dashboard')
  const corte = raw.indexOf('?')
  const path = corte >= 0 ? raw.slice(0, corte) : raw
  const search = corte >= 0 ? raw.slice(corte + 1) : ''
  return {
    path: path.startsWith('/dashboard') ? '/dashboard' : '/dashboard',
    params: new URLSearchParams(search),
  }
}

export function destinoDeNotificacion(notif, user) {
  const { path, params } = parseDestino((notif && notif.url_destino) || '/dashboard')
  const sid = solicitudIdDesdeNotificacion(notif)
  const vistaActual = params.get('vista') || ''

  if (user) {
    const permitidas = new Set(vistasPermitidas(user))
    const especialPermitida = VISTAS_ESPECIALES.has(vistaActual) && permitidas.has(vistaActual)
    if (!especialPermitida && (!vistaActual || !permitidas.has(vistaActual))) {
      const vistaRol = vistaSolicitudesDeRol(user)
      if (vistaRol && vistaRol !== 'home') params.set('vista', vistaRol)
      else params.delete('vista')
    }
  }

  const vistaFinal = params.get('vista') || ''
  if (sid && vistaFinal !== 'cotizaciones') params.set('solicitud', sid)
  const qs = params.toString()
  return qs ? `${path}?${qs}` : path
}
