/** Persistencia de la ventana activa en la URL del panel.
 *
 * Estrategia: query params sobre `/dashboard` (`/dashboard?vista=calendario&modo=semana`).
 * El path no cambia, así que recargar nunca pide una ruta nueva al servidor
 * (ni a Nginx ni a FastAPI) y no hay riesgo de 404.
 */

import { buildSidebarGroups, visibleNavKeys } from '../components/sidebarNav.js'
import { esCotizacionesRecreacion, esSolicitanteArea } from '../utils/roles.js'

export const RUTA_PANEL = '/dashboard'
export const VISTA_DEFAULT = 'home'

export const MODOS_CALENDARIO = ['dia', 'semana', 'mes']
export const PESTANAS_EMPRESA = ['resumen', 'actividades', 'promotores', 'sucursales']
export const AREAS_STATS = ['recreacion', 'empresarial']
export const PERIODOS_STATS = ['7d', '30d', 'trimestre', 'anio']
export const ESTADOS_SOLICITUD = [
  'pendiente',
  'programado',
  'por corregir',
  'finalizado',
  'eliminado',
  'reprogramacion por aprobar',
  'en reprogramacion comercial',
  'cancelacion por aprobar',
  'cancelado',
  'todas',
]
export const TIPOS_SOLICITUD = ['todas', 'por_programar', 'por_reprogramar', 'por_cancelar']
export const ESTADOS_COTIZACION = ['todas', 'por_cotizar', 'cotizando', 'en_vobo', 'por_corregir', 'aprobada']
export const LINEAS_COTIZACION = ['todas', 'eventos', 'turismo']
export const GUIAS_MCP = ['grok', 'claude', 'cursor']

const EXTRAS = ['modo', 'fecha', 'estado', 'tipo', 'empresa', 'pestana', 'area', 'periodo', 'linea', 'guia', 'dia', 'solicitud', 'q', 'fecha_desde', 'fecha_hasta']

const YMD = /^\d{4}-\d{2}-\d{2}$/

export function flagsDesdeUsuario(user = {}) {
  const cargo = user?.cargo || ''
  const isGestor = Boolean(user?.is_gestor) || cargo === 'Gestor Comercial'
  const isJefeMercadeo = Boolean(user?.is_jefe_mercadeo) || cargo === 'Jefe de Mercadeo'
  return {
    isAdmin: Boolean(user?.is_admin),
    isRecreador: Boolean(user?.is_recreador),
    isPromotor: Boolean(user?.is_promotor) && !isGestor,
    isGestor,
    isJefeMercadeo,
    isSuperAdmin: Boolean(user?.is_super_admin),
    isCotizador: Boolean(user?.is_cotizador),
    isSolicitanteArea: esSolicitanteArea(user),
    isCotizacionesRecreacion: esCotizacionesRecreacion(user),
  }
}

export function vistasPermitidas(user) {
  return visibleNavKeys(buildSidebarGroups(flagsDesdeUsuario(user)))
}

export function vistaPorDefecto() {
  return VISTA_DEFAULT
}

export function esFechaYmd(valor) {
  if (!YMD.test(String(valor || ''))) return false
  const [y, m, d] = String(valor).split('-').map(Number)
  const fecha = new Date(y, m - 1, d)
  return fecha.getFullYear() === y && fecha.getMonth() === m - 1 && fecha.getDate() === d
}

function texto(params, clave) {
  const valor = params.get(clave)
  return valor == null ? '' : String(valor).trim()
}

function unoDe(valor, permitidos, fallback = '') {
  return permitidos.includes(valor) ? valor : fallback
}

export function parsearBusqueda(search = '') {
  const raw = String(search || '')
  const params = new URLSearchParams(raw.startsWith('?') ? raw.slice(1) : raw)
  return {
    vista: texto(params, 'vista') || VISTA_DEFAULT,
    modo: texto(params, 'modo'),
    fecha: texto(params, 'fecha'),
    estado: texto(params, 'estado'),
    tipo: texto(params, 'tipo'),
    empresa: texto(params, 'empresa'),
    pestana: texto(params, 'pestana'),
    area: texto(params, 'area'),
    periodo: texto(params, 'periodo'),
    linea: texto(params, 'linea'),
    guia: texto(params, 'guia'),
    dia: texto(params, 'dia'),
    solicitud: texto(params, 'solicitud'),
    q: texto(params, 'q'),
    fecha_desde: texto(params, 'fecha_desde'),
    fecha_hasta: texto(params, 'fecha_hasta'),
  }
}

function extrasVacios() {
  return {
    modo: '',
    fecha: '',
    estado: '',
    tipo: '',
    empresa: '',
    pestana: '',
    area: '',
    periodo: '',
    linea: '',
    guia: '',
    dia: '',
    solicitud: '',
    q: '',
    fecha_desde: '',
    fecha_hasta: '',
  }
}

function sanitizarExtras(vista, parsed) {
  const extras = extrasVacios()
  if (vista === 'calendario') {
    extras.modo = unoDe(parsed.modo, MODOS_CALENDARIO, 'dia')
    extras.fecha = esFechaYmd(parsed.fecha) ? parsed.fecha : ''
  } else if (vista === 'lista') {
    extras.estado = unoDe(parsed.estado, ESTADOS_SOLICITUD, '')
    extras.tipo = unoDe(parsed.tipo, TIPOS_SOLICITUD, '')
    extras.dia = esFechaYmd(parsed.dia) ? parsed.dia : ''
  } else if (vista === 'empresas') {
    extras.empresa = /^\d+$/.test(parsed.empresa) ? parsed.empresa : ''
    extras.pestana = unoDe(parsed.pestana, PESTANAS_EMPRESA, '')
  } else if (vista === 'cotizaciones') {
    extras.estado = unoDe(parsed.estado, ESTADOS_COTIZACION, '')
    extras.linea = unoDe(parsed.linea, LINEAS_COTIZACION, '')
  } else if (vista === 'estadisticas' || vista === 'resumen') {
    extras.area = unoDe(parsed.area, AREAS_STATS, '')
    extras.periodo = unoDe(parsed.periodo, PERIODOS_STATS, '')
  } else if (vista === 'mcp-guia') {
    extras.guia = unoDe(parsed.guia, GUIAS_MCP, '')
  } else if (vista === 'historial') {
    extras.q = parsed.q || ''
    extras.estado = unoDe(parsed.estado, ESTADOS_SOLICITUD, '')
    extras.fecha_desde = esFechaYmd(parsed.fecha_desde) ? parsed.fecha_desde : ''
    extras.fecha_hasta = esFechaYmd(parsed.fecha_hasta) ? parsed.fecha_hasta : ''
  }
  extras.solicitud = /^\d+$/.test(parsed.solicitud) ? parsed.solicitud : ''
  return extras
}

export function resolverEstadoUrl(user, search = '') {
  const parsed = parsearBusqueda(search)
  const permitidas = new Set(vistasPermitidas(user))
  const pedida = parsed.vista || VISTA_DEFAULT
  const autorizada = permitidas.has(pedida)
  const vista = autorizada ? pedida : vistaPorDefecto()
  return {
    vista,
    ...sanitizarExtras(vista, parsed),
    redirigido: Boolean(user) && !autorizada,
  }
}

export function busquedaDesdeEstado(estado = {}) {
  const params = new URLSearchParams()
  const vista = estado.vista || VISTA_DEFAULT
  if (vista !== VISTA_DEFAULT) params.set('vista', vista)

  const extras = sanitizarExtras(vista, { ...extrasVacios(), ...estado })
  if (vista === 'calendario') {
    if (extras.modo && extras.modo !== 'dia') params.set('modo', extras.modo)
    if (extras.fecha) params.set('fecha', extras.fecha)
  } else if (vista === 'lista') {
    if (extras.estado && extras.estado !== 'pendiente') params.set('estado', extras.estado)
    if (extras.tipo && extras.tipo !== 'todas') params.set('tipo', extras.tipo)
    if (extras.dia) params.set('dia', extras.dia)
  } else if (vista === 'empresas') {
    if (extras.empresa) params.set('empresa', extras.empresa)
    if (extras.pestana && extras.pestana !== 'resumen') params.set('pestana', extras.pestana)
  } else if (vista === 'cotizaciones') {
    if (extras.estado && extras.estado !== 'todas') params.set('estado', extras.estado)
    if (extras.linea && extras.linea !== 'todas') params.set('linea', extras.linea)
  } else if (vista === 'estadisticas' || vista === 'resumen') {
    if (extras.area && extras.area !== 'recreacion') params.set('area', extras.area)
    if (extras.periodo) params.set('periodo', extras.periodo)
  } else if (vista === 'mcp-guia') {
    if (extras.guia && extras.guia !== 'grok') params.set('guia', extras.guia)
  } else if (vista === 'historial') {
    if (extras.q) params.set('q', extras.q)
    if (extras.estado && extras.estado !== 'todas') params.set('estado', extras.estado)
    if (extras.fecha_desde) params.set('fecha_desde', extras.fecha_desde)
    if (extras.fecha_hasta) params.set('fecha_hasta', extras.fecha_hasta)
  }

  if (extras.solicitud) params.set('solicitud', extras.solicitud)

  return params.toString()
}

export function urlPanel(estado = {}) {
  const qs = busquedaDesdeEstado(estado)
  return qs ? `${RUTA_PANEL}?${qs}` : RUTA_PANEL
}

export function destinoTrasLogin(next) {
  if (!next) return RUTA_PANEL
  let candidato = String(next)
  try {
    candidato = decodeURIComponent(candidato)
  } catch {
    return RUTA_PANEL
  }
  if (!candidato.startsWith(RUTA_PANEL)) return RUTA_PANEL
  if (candidato.startsWith('//') || candidato.includes('://')) return RUTA_PANEL
  const [path, search = ''] = candidato.split('?')
  if (path !== RUTA_PANEL) return RUTA_PANEL
  return search ? `${RUTA_PANEL}?${search}` : RUTA_PANEL
}

export function mezclarEstado(actual, parcial = {}) {
  const siguiente = { ...extrasVacios(), ...actual, ...parcial }
  if (parcial.vista && parcial.vista !== actual.vista) {
    for (const clave of EXTRAS) {
      if (!(clave in parcial)) siguiente[clave] = ''
    }
  }
  return siguiente
}

export function crearHistorial(inicial = '') {
  const entradas = [inicial]
  let indice = 0
  return {
    actual() {
      return entradas[indice]
    },
    push(search) {
      const valor = String(search || '')
      if (valor === entradas[indice]) return entradas[indice]
      entradas.splice(indice + 1)
      entradas.push(valor)
      indice += 1
      return valor
    },
    replace(search) {
      entradas[indice] = String(search || '')
      return entradas[indice]
    },
    atras() {
      if (indice > 0) indice -= 1
      return entradas[indice]
    },
    adelante() {
      if (indice < entradas.length - 1) indice += 1
      return entradas[indice]
    },
    get length() {
      return entradas.length
    },
  }
}
