/** Estado y conteo del panel desplegable de filtros en Solicitudes. */

export const PANEL_FILTROS_ABIERTO_INICIAL = false

export const FILTROS_SOLICITUDES_BASE = {
  search: '',
  incluirAdmin: false,
  fechaDesde: '',
  fechaHasta: '',
  filtroEstado: 'pendiente',
  sortDir: 'asc',
  tipoSolicitud: 'todas',
}

export function panelFiltrosInicial() {
  return PANEL_FILTROS_ABIERTO_INICIAL
}

export function togglePanelFiltros(abierto) {
  return !Boolean(abierto)
}

function estadoNormalizado(filtroEstado) {
  if (filtroEstado == null || filtroEstado === '') return 'todas'
  return String(filtroEstado)
}

/** Cuenta filtros distintos del estado base (búsqueda, fechas, estado, orden, cola, administrativas). */
export function contarFiltrosActivos({
  search = '',
  incluirAdmin = false,
  fechaDesde = '',
  fechaHasta = '',
  filtroEstado = 'pendiente',
  sortDir = 'asc',
  tipoSolicitud = 'todas',
} = {}) {
  let total = 0
  if (String(search || '').trim()) total += 1
  if (incluirAdmin) total += 1
  if (fechaDesde) total += 1
  if (fechaHasta) total += 1
  if (estadoNormalizado(filtroEstado) !== FILTROS_SOLICITUDES_BASE.filtroEstado) total += 1
  if (sortDir && sortDir !== FILTROS_SOLICITUDES_BASE.sortDir) total += 1
  if (tipoSolicitud && tipoSolicitud !== FILTROS_SOLICITUDES_BASE.tipoSolicitud) total += 1
  return total
}

export function hayFiltrosActivos(filtros) {
  return contarFiltrosActivos(filtros) > 0
}

export function filtrosSolicitudesLimpios() {
  return { ...FILTROS_SOLICITUDES_BASE }
}

export function etiquetaBotonFiltros(cantidad) {
  const n = Number(cantidad) || 0
  return n > 0 ? `Filtros y búsqueda (${n})` : 'Filtros y búsqueda'
}
