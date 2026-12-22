import { formatHora } from '../utils/timeFormat'

export const MENSAJE_SIN_CAMBIO =
  'Debes cambiar al menos la fecha, el horario o la actividad respecto a la programación actual.'

function texto(valor) {
  return valor == null ? '' : String(valor).trim()
}

export function esVacioOCero(valor) {
  const t = texto(valor)
  return !t || t === '0'
}

export function normalizarFecha(valor) {
  const t = texto(valor)
  if (!t || t === '0') return ''
  const ymd = t.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ''
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return ''
  return ymd
}

export function normalizarHora(valor) {
  const t = texto(valor)
  if (!t || t === '0') return ''
  const match = t.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/)
  if (!match) return ''
  const h = Number(match[1])
  const m = Number(match[2])
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) return ''
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function normalizarActividad(valor) {
  return texto(valor).replace(/\s+/g, ' ')
}

export function formatFechaDMY(ymd) {
  const n = normalizarFecha(ymd)
  if (!n) return ymd || '—'
  const [y, m, d] = n.split('-')
  return `${d}/${m}/${y}`
}

export function resumenProgramacionActual(solicitud) {
  if (!solicitud) return ''
  const fecha = formatFechaDMY(solicitud.fecha_evento)
  const inicio = formatHora(solicitud.hora_inicio) || '—'
  const fin = formatHora(solicitud.hora_fin) || '—'
  const actividad = normalizarActividad(solicitud.tipo_servicio) || '—'
  return `${fecha} · ${inicio} – ${fin} · ${actividad}`
}

export function programacionIdentica(form, solicitud) {
  if (!form || !solicitud) return false
  const fecha = normalizarFecha(form.fecha_evento)
  const inicio = normalizarHora(form.hora_inicio)
  const fin = normalizarHora(form.hora_fin)
  const actividad = normalizarActividad(form.tipo_servicio)
  if (!fecha || !inicio || !fin || !actividad || actividad === '0') return false
  return (
    fecha === normalizarFecha(solicitud.fecha_evento)
    && inicio === normalizarHora(solicitud.hora_inicio)
    && fin === normalizarHora(solicitud.hora_fin)
    && actividad === normalizarActividad(solicitud.tipo_servicio)
  )
}

export function validarReprogramacion(form, solicitud) {
  const errors = {}
  if (esVacioOCero(form.fecha_evento) || !normalizarFecha(form.fecha_evento)) {
    errors.fecha_evento = 'Indica una fecha válida'
  }
  const actividad = normalizarActividad(form.tipo_servicio)
  if (esVacioOCero(form.tipo_servicio) || !actividad) {
    errors.tipo_servicio = 'Indica la nueva actividad'
  }
  const inicio = normalizarHora(form.hora_inicio)
  const fin = normalizarHora(form.hora_fin)
  if (!inicio) errors.hora_inicio = 'Indica una hora de inicio válida'
  if (!fin) errors.hora_fin = 'Indica una hora de fin válida'
  if (inicio && fin && fin <= inicio) {
    errors.hora_fin = 'La hora de fin debe ser mayor a la de inicio'
  }
  const motivo = texto(form.motivo)
  if (!motivo || motivo === '0') {
    errors.motivo = 'Escribe el motivo del cambio'
  }
  const identica = programacionIdentica(form, solicitud)
  return {
    errors,
    identica,
    valido: Object.keys(errors).length === 0 && !identica,
  }
}
