export const PRESETS_CADUCIDAD = [
  { id: '2h', label: '2 horas' },
  { id: '24h', label: '24 horas' },
  { id: '48h', label: '48 horas' },
  { id: '7d', label: '7 días' },
]

export function puedeGestionarEnlaces(user) {
  return Boolean(user?.is_admin || user?.is_super_admin)
}

export function etiquetaEnlaceExterno(sol) {
  if (!sol?.origen_publico) return ''
  const area = String(sol.solicitante_externo_area || sol.empresa || '').trim()
  return area ? `Enlace externo · ${area}` : 'Enlace externo'
}

export function formatearCaducidadBogota(iso) {
  if (!iso) return '—'
  const fecha = new Date(iso)
  if (Number.isNaN(fecha.getTime())) return '—'
  return fecha.toLocaleString('es-CO', {
    timeZone: 'America/Bogota',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function urlPublicaEnlace(token, origin = typeof window !== 'undefined' ? window.location.origin : '') {
  if (!token) return ''
  return `${origin.replace(/\/$/, '')}/solicitud/${token}`
}

export function horaFinMayor(inicio, fin) {
  if (!inicio || !fin) return false
  return fin > inicio
}
