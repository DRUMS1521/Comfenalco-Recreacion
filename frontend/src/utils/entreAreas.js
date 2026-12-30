export const AREA_DEPORTES = 'Deportes'
export const NOMBRE_ENTRE_AREAS_DEPORTES = 'Comfenalco · Entre áreas (Deportes)'
export const TIPOS_PUBLICO_ENTRE_AREAS = [
  'Infantil',
  'Juvenil',
  'Adultos',
  'Adulto mayor',
  'Familiar / Mixto',
]

export function esSolicitudDeportes(sol) {
  return String(sol?.area_solicitante || '').trim() === AREA_DEPORTES
}

export function esSolicitudEntreAreas(sol) {
  return Boolean(sol?.es_entre_areas)
}

export function nombreVisibleEntreAreas(sol) {
  if (!esSolicitudEntreAreas(sol)) return ''
  const area = String(sol?.area_solicitante || AREA_DEPORTES).trim() || AREA_DEPORTES
  const base = `Comfenalco · Entre áreas (${area})`
  const lugar = String(sol?.direccion || '').trim()
  if (lugar && !String(sol?.empresa || '').includes(lugar)) return `${base} · ${lugar}`
  return String(sol?.empresa || '').trim() || base
}

export function notificacionMencionaDeportes(notif) {
  const texto = `${notif?.titulo || ''} ${notif?.mensaje || ''}`
  return /Deportes/i.test(texto)
}

export function notificacionMencionaEntreAreas(notif) {
  const texto = `${notif?.titulo || ''} ${notif?.mensaje || ''}`
  return /Entre áreas/i.test(texto)
}
