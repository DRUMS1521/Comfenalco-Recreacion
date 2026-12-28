/** Visibilidad y agrupación del menú lateral. Conserva los mismos permisos por rol. */

export const SIDEBAR_GROUPS_STORAGE_KEY = 'comfenalco.sidebar.groups'

export const SIDEBAR_GROUP_META = {
  operacion: { id: 'operacion', label: 'OPERACIÓN', accent: 'emerald' },
  comercial: { id: 'comercial', label: 'COMERCIAL', accent: 'amber' },
  control: { id: 'control', label: 'CONTROL Y EQUIPO', accent: 'blue' },
  sistema: { id: 'sistema', label: 'SISTEMA E IA', accent: 'violet' },
}

export function resolveSidebarAccess({
  isAdmin = false,
  isRecreador = false,
  isPromotor = false,
  isGestor = false,
  isJefeMercadeo = false,
  isCotizador = false,
  isSolicitanteArea = false,
  isCotizacionesRecreacion = false,
} = {}) {
  const puedeCotizar = Boolean(
    isAdmin || isPromotor || isGestor || isCotizador || isCotizacionesRecreacion,
  )
  const soloCotizaciones = Boolean(
    isCotizador && !isAdmin && !isPromotor && !isRecreador && !isGestor && !isJefeMercadeo,
  )
  // Recreador y cotizador exclusivo no radican. Promotor, gestor, jefe,
  // recreación y admin sí ven el CTA de nueva solicitud en el rail.
  const puedeNuevaSolicitud = Boolean(!isRecreador && !soloCotizaciones)
  return { puedeCotizar, soloCotizaciones, puedeNuevaSolicitud }
}

function item(key, label, extra = {}) {
  return { key, label, ...extra }
}

export function buildSidebarGroups(flags = {}, badgeCount = 0) {
  const {
    isAdmin = false,
    isRecreador = false,
    isPromotor = false,
    isGestor = false,
    isJefeMercadeo = false,
    isSuperAdmin = false,
    isSolicitanteArea = false,
    isCotizacionesRecreacion = false,
  } = flags

  const { puedeCotizar, soloCotizaciones } = resolveSidebarAccess(flags)
  const calendarioBadge = badgeCount > 0 ? badgeCount : null

  let operacion = []
  let comercial = []
  let control = []
  let sistema = []

  const inicio = item('home', 'Inicio')

  if (soloCotizaciones) {
    operacion = [inicio, item('cotizaciones', 'Cotizaciones')]
    sistema = [item('mcp-guia', 'Conectar mi IA')]
  } else if (isJefeMercadeo) {
    operacion = [
      inicio,
      item('calendario', 'Calendario completo'),
      item('empresas', 'Empresas'),
    ]
    comercial = [item('cotizaciones', 'Cotizaciones')]
    control = [item('resumen', 'Estadísticas')]
    sistema = [item('mcp-guia', 'Conectar mi IA')]
  } else if (isGestor) {
    operacion = [
      inicio,
      item('validacion', 'Solicitudes'),
      item('calendario', 'Calendario completo'),
    ]
    comercial = [
      item('empresas', 'Empresas'),
      ...(puedeCotizar ? [item('cotizaciones', 'Cotizaciones')] : []),
    ]
    control = [item('estadisticas', 'Estadísticas de mi equipo')]
    sistema = [item('mcp-guia', 'Conectar mi IA')]
  } else if (isPromotor) {
    operacion = [
      inicio,
      item('inicio', 'Solicitudes'),
      item('calendario', 'Calendario'),
    ]
    comercial = puedeCotizar ? [item('cotizaciones', 'Cotizaciones')] : []
    control = [item('estadisticas', 'Estadísticas')]
    sistema = [item('mcp-guia', 'Conectar mi IA')]
  } else if (isSolicitanteArea) {
    operacion = [
      inicio,
      item('lista', 'Solicitudes'),
      item('calendario', 'Calendario'),
    ]
    comercial = isCotizacionesRecreacion ? [item('cotizaciones', 'Cotizaciones')] : []
    sistema = [item('mcp-guia', 'Conectar mi IA')]
  } else {
    operacion = [
      inicio,
      item('lista', isRecreador ? 'Mis Asignaciones' : 'Solicitudes', isAdmin
        ? { children: [item('historial', 'Historial')] }
        : {}),
      item('calendario', 'Calendario', { badge: calendarioBadge }),
      ...(isAdmin ? [item('empresas', 'Empresas')] : []),
    ]
    comercial = puedeCotizar ? [item('cotizaciones', 'Cotizaciones')] : []
    control = [
      item('estadisticas', 'Estadísticas'),
      ...(isRecreador ? [item('horas-extra', 'Mis Horas Extras')] : []),
      ...(isAdmin && !isRecreador ? [item('horas-extra', 'Horas Extras y Recargos')] : []),
      ...(isSuperAdmin ? [item('viaticos', 'Mis Viáticos')] : []),
    ]
    sistema = [
      ...(isSuperAdmin ? [item('usuarios', 'Usuarios')] : []),
      ...(isSuperAdmin ? [item('mcp-admin', 'MCP / IA', { live: true })] : []),
      item('mcp-guia', 'Conectar mi IA'),
    ]
  }

  return [
    { ...SIDEBAR_GROUP_META.operacion, items: operacion },
    { ...SIDEBAR_GROUP_META.comercial, items: comercial },
    { ...SIDEBAR_GROUP_META.control, items: control },
    { ...SIDEBAR_GROUP_META.sistema, items: sistema },
  ].filter((grupo) => grupo.items.length > 0)
}

export function itemContieneTab(entrada, tab) {
  if (!entrada) return false
  if (entrada.key === tab) return true
  return Array.isArray(entrada.children) && entrada.children.some((hijo) => hijo.key === tab)
}

export function visibleNavKeys(groups) {
  return groups.flatMap((grupo) =>
    grupo.items.flatMap((entrada) => [
      entrada.key,
      ...(entrada.children || []).map((hijo) => hijo.key),
    ]),
  )
}

export function findGroupIdForTab(groups, tab) {
  return groups.find((grupo) => grupo.items.some((entrada) => itemContieneTab(entrada, tab)))?.id ?? null
}

export function submenuDeItem(groups, parentKey) {
  for (const grupo of groups) {
    const padre = grupo.items.find((entrada) => entrada.key === parentKey)
    if (padre) return padre.children || []
  }
  return []
}

export function defaultGroupOpenState() {
  return { operacion: true, comercial: true, control: true, sistema: true }
}

export function readGroupOpenState(storage) {
  const defaults = defaultGroupOpenState()
  try {
    const raw = storage?.getItem(SIDEBAR_GROUPS_STORAGE_KEY)
    if (!raw) return defaults
    const parsed = JSON.parse(raw)
    return {
      operacion: parsed.operacion !== false,
      comercial: parsed.comercial !== false,
      control: parsed.control !== false,
      sistema: parsed.sistema !== false,
    }
  } catch {
    return defaults
  }
}

export function writeGroupOpenState(storage, state) {
  try {
    storage?.setItem(SIDEBAR_GROUPS_STORAGE_KEY, JSON.stringify(state))
  } catch {
    /* almacenamiento no disponible */
  }
}

export function focoEnCampoEditable(target) {
  if (!target || typeof target !== 'object') return false
  const tag = String(target.tagName || '').toLowerCase()
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true
  if (target.isContentEditable) return true
  return Boolean(target.closest?.('[contenteditable="true"]'))
}

export function hayModalBloqueante(doc = typeof document !== 'undefined' ? document : null) {
  return Boolean(doc?.querySelector('.modal-overlay, [data-modal-overlay]'))
}
