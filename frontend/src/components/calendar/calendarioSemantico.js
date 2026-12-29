/** Estilos semánticos Opción 3 (Executive Comfenalco) compartidos por ambos calendarios. */

import {
  GRADIENTE_CALENDARIO_MUNICIPIO,
  GRADIENTE_CALENDARIO_PERMISO,
  GRADIENTE_CALENDARIO_TURISMO,
  estiloCalendario,
  origenCalendario,
} from '../../comercial/constants.js'
import { agruparFranjas } from './calendarioDia.js'

export const TIPOS_TARJETA_CALENDARIO = [
  'permiso',
  'turismo',
  'municipio',
  'interna',
  'sin_recreador',
  'programada',
]

export const LEYENDA_SEMANTICA_CALENDARIO = [
  { key: 'programada', label: 'Programada', color: '#16A34A' },
  { key: 'sin_recreador', label: 'Sin recreador', color: '#D97706' },
  { key: 'interna', label: 'Interna/Descanso', color: '#64748B' },
  { key: 'municipio', label: 'Viaje', color: GRADIENTE_CALENDARIO_MUNICIPIO },
  { key: 'turismo', label: 'Turismo', color: GRADIENTE_CALENDARIO_TURISMO },
  { key: 'permiso', label: 'Permiso', color: GRADIENTE_CALENDARIO_PERMISO },
]

const ESTADOS_SIN_RECREADOR = new Set(['pendiente', 'pendiente_gestor'])

function normalizarTexto(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

export function esFinDeSemana(fecha) {
  const d = fecha instanceof Date ? fecha : new Date(fecha)
  const dia = d.getDay()
  return dia === 0 || dia === 6
}

export function esActividadInternaCalendario(evento) {
  if (!evento) return false
  if (evento.interno) return true
  if (String(evento.categoria_origen || '').toLowerCase() === 'administrativo') return true
  const tipo = normalizarTexto(evento.tipo_servicio)
  const empresa = normalizarTexto(evento.empresa)
  if (
    tipo.includes('actividad interna')
    || tipo.includes('programa interno')
    || tipo.includes('tarea administrativa')
    || tipo.includes('descanso')
    || tipo.includes('apoyo oficina')
    || tipo.includes('cumpleanos')
  ) {
    return true
  }
  if (
    empresa.includes('descanso')
    || empresa.includes('apoyo oficina')
    || empresa.includes('cumpleanos')
  ) {
    return true
  }
  return false
}

export function tieneRecreadorAsignado(evento) {
  if (!evento) return false
  if (Array.isArray(evento.recreadores_asignados) && evento.recreadores_asignados.length > 0) return true
  if (Array.isArray(evento.recreadores) && evento.recreadores.length > 0) return true
  if (evento.recreador_id) return true
  const nombre = String(
    evento.recreador || evento.recreador_full_name || evento.recreador_username || '',
  ).trim()
  return Boolean(nombre)
}

/**
 * Prioridad: Permiso > Turismo > Viaje > Interna/Descanso > Sin recreador > Programada.
 */
export function clasificarTarjetaCalendario(evento) {
  const origen = origenCalendario(evento)
  if (origen === 'permiso') return 'permiso'
  if (origen === 'turismo') return 'turismo'
  if (origen === 'municipio') return 'municipio'
  if (esActividadInternaCalendario(evento)) return 'interna'
  const estado = String(evento?.estado || '').toLowerCase()
  if (evento?.alerta_sin_recreador || ESTADOS_SIN_RECREADOR.has(estado) || !tieneRecreadorAsignado(evento)) {
    return 'sin_recreador'
  }
  return 'programada'
}

export function aparienciaTarjetaCalendario(evento) {
  const tipo = clasificarTarjetaCalendario(evento)
  const origen = origenCalendario(evento)
  const estiloOrigen = estiloCalendario(evento)
  const textoClaro = tipo === 'permiso' || tipo === 'turismo' || tipo === 'municipio'
  return {
    tipo,
    origen,
    textoClaro,
    mostrarPillSinRecreador: tipo === 'sin_recreador',
    className: `cal-tarjeta cal-tarjeta--${tipo}${textoClaro ? ' text-white' : ''}`,
    style: estiloOrigen || undefined,
    horaClassName: tipo === 'programada' ? 'cal-hora-programada' : '',
  }
}

export function resumenPeriodoCalendario(eventos) {
  const lista = Array.isArray(eventos) ? eventos : []
  let programadas = 0
  let sinRecreador = 0
  let viajesTurismo = 0
  lista.forEach((evento) => {
    const tipo = clasificarTarjetaCalendario(evento)
    if (tipo === 'programada') programadas += 1
    if (tipo === 'sin_recreador') sinRecreador += 1
    if (tipo === 'turismo' || tipo === 'municipio') viajesTurismo += 1
  })
  return {
    actividades: lista.length,
    programadas,
    sinRecreador,
    viajesTurismo,
  }
}

export function textoResumenPeriodo(resumen) {
  const r = resumen || resumenPeriodoCalendario([])
  const actividades = `${r.actividades} actividad${r.actividades !== 1 ? 'es' : ''}`
  const programadas = `${r.programadas} programada${r.programadas !== 1 ? 's' : ''}`
  return `${actividades} · ${programadas} · ${r.sinRecreador} sin recreador · ${r.viajesTurismo} viajes/turismo`
}

export function agruparMananaTarde(eventos) {
  return agruparFranjas(eventos)
}

export function clasesColumnaDia({ esHoy = false, esFinde = false } = {}) {
  return [
    esHoy ? 'is-hoy' : '',
    esFinde ? 'is-finde' : '',
  ].filter(Boolean).join(' ')
}
