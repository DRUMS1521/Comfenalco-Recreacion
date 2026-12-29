import { nombreEmpresaSinNit } from '../utils/empresa.js'

export const ESTADOS_DESTINO = ['programado', 'por corregir']

export const ESTADO_UI = {
  pendiente: {
    label: 'Pendiente',
    subtitulo: 'En espera',
    tono: 'pendiente',
  },
  programado: {
    label: 'Programado',
    subtitulo: 'Agendar',
    tono: 'programado',
  },
  'por corregir': {
    label: 'Por Corregir',
    subtitulo: 'Devolver',
    tono: 'corregir',
  },
  eliminado: {
    label: 'Cancelar solicitud',
    subtitulo: 'Cancelar',
    tono: 'corregir',
  },
  'reprogramacion por aprobar': {
    label: 'Reprogramación por aprobar',
    subtitulo: 'Revisar',
    tono: 'reprog',
  },
  'devuelta por recreacion': {
    label: 'Por Corregir',
    subtitulo: 'Devolver',
    tono: 'corregir',
  },
  devuelto: {
    label: 'Por Corregir',
    subtitulo: 'Devolver',
    tono: 'corregir',
  },
}

const NOTAS = {
  programado: 'Al continuar podrás confirmar o ajustar horario y recreadores.',
  'por corregir': 'Al continuar podrás indicar el motivo para devolver la solicitud.',
}

export function etiquetaEstado(estado) {
  return ESTADO_UI[estado]?.label || estado || ''
}

export function estadoComparable(estado) {
  if (estado === 'devuelta por recreacion' || estado === 'devuelto') return 'por corregir'
  return estado
}

export function esEstadoActual(destino, estadoSolicitud) {
  return estadoComparable(destino) === estadoComparable(estadoSolicitud)
}

export function destinoSeleccionable(destino, estadoSolicitud) {
  if (!ESTADOS_DESTINO.includes(destino)) return false
  if (!esEstadoActual(destino, estadoSolicitud)) return true
  // Una solicitud ya programada se puede reabrir para ajustar horario y recreadores.
  return destino === 'programado'
}

export function destinoPorDefecto(estadoSolicitud) {
  const actual = estadoComparable(estadoSolicitud)
  // Si ya está programada, el usuario elige actualizar asignación o devolver.
  if (actual === 'programado') return null
  return 'programado'
}

export function subtituloDestino(destino, estadoSolicitud) {
  if (esEstadoActual(destino, estadoSolicitud)) {
    return destino === 'programado' ? 'Actualizar' : 'Actual'
  }
  return ESTADO_UI[destino]?.subtitulo || ''
}

export function subtituloModal(solicitud) {
  const empresa = nombreEmpresaSinNit(solicitud?.empresa) || solicitud?.empresa || ''
  const actividad = String(solicitud?.tipo_servicio || '').trim()
  const id = solicitud?.id
  if (empresa && actividad) return `${empresa} · ${actividad}`
  if (empresa && id != null && id !== '') return `${empresa} · Solicitud #${id}`
  if (empresa) return empresa
  if (actividad) return actividad
  if (id != null && id !== '') return `Solicitud #${id}`
  return ''
}

export function hayDestinoNuevo(selected, estadoSolicitud) {
  if (!selected || selected === 'eliminado') return false
  if (!ESTADOS_DESTINO.includes(selected)) return false
  if (!esEstadoActual(selected, estadoSolicitud)) return true
  return selected === 'programado' && estadoComparable(estadoSolicitud) === 'programado'
}

export function notaContextual(selected, estadoSolicitud) {
  if (!hayDestinoNuevo(selected, estadoSolicitud)) {
    return 'Elige un destino distinto al estado actual.'
  }
  if (selected === 'programado' && esEstadoActual(selected, estadoSolicitud)) {
    return 'Al continuar podrás confirmar o ajustar horario y recreadores.'
  }
  return NOTAS[selected] || 'Elige un destino distinto al estado actual.'
}

export function etiquetaContinuarDestino(selected, estadoSolicitud) {
  if (!hayDestinoNuevo(selected, estadoSolicitud)) return 'Continuar'
  if (selected === 'programado' && esEstadoActual(selected, estadoSolicitud)) {
    return 'Continuar a Programado'
  }
  return `Continuar a ${etiquetaEstado(selected)}`
}

export function destinoNuevoLabel(selected, estadoSolicitud) {
  if (!hayDestinoNuevo(selected, estadoSolicitud)) return 'Elige un destino'
  return etiquetaEstado(selected)
}

export function tonoDestino(estado) {
  return ESTADO_UI[estado]?.tono || 'neutro'
}
