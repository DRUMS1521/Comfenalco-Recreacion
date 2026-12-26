export const POLL_MS = 15000
export const TOAST_MS = 5000
export const MAX_TOASTS = 2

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
