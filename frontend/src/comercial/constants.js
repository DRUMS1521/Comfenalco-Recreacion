export const ESTADOS = {
  'en validacion comercial': { label: 'En validación comercial', corto: 'En validación', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]', chip: 'bg-[#1D4ED8] text-white', color: '#1D4ED8' },
  pendiente: { label: 'Pendiente Recreación', corto: 'Pendiente', cls: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]', chip: 'bg-[#B45309] text-white', color: '#B45309' },
  programado: { label: 'Programado', corto: 'Programado', cls: 'bg-[#ECFDF5] text-[#166534] border-[#BBF7D0]', chip: 'bg-[#1A6B3A] text-white', color: '#1A6B3A' },
  'por corregir': { label: 'Por corregir', corto: 'Por corregir', cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]', chip: 'bg-[#B91C1C] text-white', color: '#B91C1C' },
  'devuelta por recreacion': { label: 'Por corregir', corto: 'Por corregir', cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]', chip: 'bg-[#B91C1C] text-white', color: '#B91C1C' },
  'en revision del gestor': { label: 'Por corregir', corto: 'Por corregir', cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]', chip: 'bg-[#B91C1C] text-white', color: '#B91C1C' },
  finalizado: { label: 'Finalizada', corto: 'Finalizada', cls: 'bg-[#ECFDF5] text-[#166534] border-[#BBF7D0]', chip: 'bg-[#1A6B3A] text-white', color: '#1A6B3A' },
  interno: { label: 'Interno', corto: 'Interno', cls: 'bg-ink-100 text-ink-700 border-ink-200', chip: 'bg-ink-700 text-white', color: '#374151' },
  'en reprogramacion comercial': { label: 'En reprogramación comercial', corto: 'Reprogramación', cls: 'bg-[#FFFBEB] text-[#78350F] border-[#FDE68A]', chip: 'bg-[#B45309] text-white', color: '#D97706' },
  'reprogramacion por aprobar': { label: 'Reprogramación por aprobar', corto: 'Reprog. Recreación', cls: 'bg-[#FFFBEB] text-[#78350F] border-[#FDE68A]', chip: 'bg-[#B45309] text-white', color: '#D97706' },
  'cancelacion por aprobar': { label: 'Cancelación por aprobar', corto: 'Cancelación', cls: 'bg-[#FFF5F5] text-[#881337] border-[#FECDD3]', chip: 'bg-[#BE123C] text-white', color: '#BE123C' },
  cancelado: { label: 'Cancelada', corto: 'Cancelada', cls: 'bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]', chip: 'bg-[#334155] text-white', color: '#334155' },
  eliminado: { label: 'Eliminado', corto: 'Eliminado', cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]', chip: 'bg-[#B91C1C] text-white', color: '#B91C1C' },
}

export const ESTADOS_FILTRO = [
  'en validacion comercial',
  'pendiente',
  'programado',
  'por corregir',
  'devuelta por recreacion',
  'en reprogramacion comercial',
  'reprogramacion por aprobar',
  'cancelacion por aprobar',
  'cancelado',
  'finalizado',
]

// Catálogo oficial. Otro queda siempre al final.
export const TIPOS_SERVICIO = [
  'Pausa Activa',
  'Cardio Rumba',
  'Recreación Corporativa',
  'Carrera de Observación',
  'Dance Ball Fit',
  'Rumba Kids',
  'Rumba Dorada',
  'Fiesta Infantil',
  'Maestro de Ceremonia',
  'Baby Shower',
  'Logística',
  'Decoración',
  'Otro',
]

export const TIPOS_SERVICIO_NUEVOS = [
  'Fiesta Infantil',
  'Maestro de Ceremonia',
  'Baby Shower',
  'Logística',
  'Decoración',
]

// Colores fijos por TIPO de solicitud. Nunca por empresa.
export const COLOR_TIPO = {
  'Pausa Activa': '#14532D',
  'Cardio Rumba': '#16A34A',
  'Recreación Corporativa': '#86EFAC',
  'Carrera de Observación': '#1D4ED8',
  'Dance Ball Fit': '#2563eb',
  'Rumba Kids': '#f97316',
  'Rumba Dorada': '#7c3aed',
  'Fiesta Infantil': '#DB2777',
  'Maestro de Ceremonia': '#0F766E',
  'Baby Shower': '#C026D3',
  'Logística': '#0369A1',
  'Decoración': '#CA8A04',
  Otro: '#6B7280',
  'Programa interno': '#1A6B3A',
}

export function colorTipo(tipo) {
  return COLOR_TIPO[tipo] || '#4B5563'
}

function hexARgb(hex) {
  const limpio = String(hex || '').replace('#', '')
  const valor = limpio.length === 3
    ? limpio.split('').map((c) => c + c).join('')
    : limpio.padEnd(6, '0').slice(0, 6)
  return [
    parseInt(valor.slice(0, 2), 16) || 0,
    parseInt(valor.slice(2, 4), 16) || 0,
    parseInt(valor.slice(4, 6), 16) || 0,
  ]
}

function canalLineal(canal) {
  const valor = canal / 255
  return valor <= 0.03928 ? valor / 12.92 : ((valor + 0.055) / 1.055) ** 2.4
}

function luminanciaRelativa(hex) {
  const [r, g, b] = hexARgb(hex)
  return 0.2126 * canalLineal(r) + 0.7152 * canalLineal(g) + 0.0722 * canalLineal(b)
}

function contraste(l1, l2) {
  const claro = Math.max(l1, l2)
  const oscuro = Math.min(l1, l2)
  return (claro + 0.05) / (oscuro + 0.05)
}

export function textoSobreTipo(tipo) {
  const fondo = luminanciaRelativa(colorTipo(tipo))
  const contrasteBlanco = contraste(fondo, 1)
  const contrasteOscuro = contraste(fondo, luminanciaRelativa('#0F172A'))
  return contrasteOscuro >= contrasteBlanco ? '#0F172A' : '#FFFFFF'
}

export const TEXTO_CALENDARIO_ORIGEN = '#FFFFFF'
export const TEXTO_SECUNDARIO_CALENDARIO = 'rgba(255, 255, 255, 0.92)'
export const BORDE_CALENDARIO_ORIGEN = 'rgba(255, 255, 255, 0.22)'

export const GRADIENTE_CALENDARIO_PERMISO = 'linear-gradient(135deg, #F59E0B 0%, #EA580C 100%)'
export const GRADIENTE_CALENDARIO_TURISMO = 'linear-gradient(135deg, #E11D48 0%, #BE185D 100%)'
export const GRADIENTE_CALENDARIO_MUNICIPIO = 'linear-gradient(135deg, #0D9488 0%, #0F766E 100%)'

export const ACENTO_CALENDARIO_PERMISO = '#EA580C'
export const ACENTO_CALENDARIO_TURISMO = '#BE185D'
export const ACENTO_CALENDARIO_MUNICIPIO = '#0F766E'

export const ETIQUETA_CALENDARIO = {
  permiso: 'PERMISO',
  turismo: 'TURISMO',
  municipio: 'MUNICIPIO',
}

const ESTILOS_ORIGEN = {
  permiso: {
    background: GRADIENTE_CALENDARIO_PERMISO,
    color: TEXTO_CALENDARIO_ORIGEN,
    borderColor: BORDE_CALENDARIO_ORIGEN,
    boxShadow: '0 8px 18px rgba(234, 88, 12, 0.20)',
  },
  turismo: {
    background: GRADIENTE_CALENDARIO_TURISMO,
    color: TEXTO_CALENDARIO_ORIGEN,
    borderColor: BORDE_CALENDARIO_ORIGEN,
    boxShadow: '0 8px 18px rgba(190, 24, 93, 0.20)',
  },
  municipio: {
    background: GRADIENTE_CALENDARIO_MUNICIPIO,
    color: TEXTO_CALENDARIO_ORIGEN,
    borderColor: BORDE_CALENDARIO_ORIGEN,
    boxShadow: '0 8px 18px rgba(15, 118, 110, 0.20)',
  },
}

export function acentoCalendario(origen) {
  if (origen === 'permiso') return ACENTO_CALENDARIO_PERMISO
  if (origen === 'turismo') return ACENTO_CALENDARIO_TURISMO
  if (origen === 'municipio') return ACENTO_CALENDARIO_MUNICIPIO
  return '#1A6B3A'
}

function normalizarOrigen(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
}

function contieneTurismo(valor) {
  return normalizarOrigen(valor).includes('TURISMO')
}

function esTextoPermiso(valor) {
  const texto = normalizarOrigen(valor)
  if (!texto) return false
  const limpio = texto.replace(/\bPERMISO DE USO\b/g, ' ')
  return /\bPERMISOS?\b/.test(limpio)
}

export function esViajeMunicipio(evento) {
  const ciudad = normalizarOrigen(evento?.ciudad)
  return Boolean(ciudad) && ciudad !== 'IBAGUE'
}

export function origenCalendario(evento) {
  if (!evento) return null
  if (['permiso', 'turismo', 'municipio'].includes(evento.origen_calendario)) {
    return evento.origen_calendario
  }
  if (
    esTextoPermiso(evento.tipo_servicio)
    || esTextoPermiso(evento.empresa)
    || esTextoPermiso(evento.observaciones)
    || esTextoPermiso(evento.categoria_origen_motivo)
  ) {
    return 'permiso'
  }
  if (
    contieneTurismo(evento.empresa)
    || contieneTurismo(evento.contacto)
    || contieneTurismo(evento.direccion)
    || contieneTurismo(evento.observaciones)
    || contieneTurismo(evento.user_cargo)
    || contieneTurismo(evento.user_empresa)
  ) {
    return 'turismo'
  }
  if (esViajeMunicipio(evento)) return 'municipio'
  return null
}

export function estiloCalendario(evento) {
  const origen = origenCalendario(evento)
  return ESTILOS_ORIGEN[origen] || null
}

export function opcionesTipoServicio(actual) {
  const valor = (actual || '').trim()
  if (valor && !TIPOS_SERVICIO.includes(valor)) {
    return [...TIPOS_SERVICIO.slice(0, -1), valor, 'Otro']
  }
  return TIPOS_SERVICIO
}

export const ESTADOS_REPROGRAMABLES = ['programado']

export const PREFIJO_RECHAZO_REPROGRAMACION = 'Reprogramación rechazada — definir nueva fecha'

export function rechazoReprogramacionPendiente(sol) {
  if (!sol || sol.estado !== 'por corregir') return false
  if ((sol.motivo_congelacion || '').trim()) return true
  if ((sol.motivo_devolucion || '').startsWith(PREFIJO_RECHAZO_REPROGRAMACION)) return true
  const ultima = sol.reprogramaciones?.[sol.reprogramaciones.length - 1]
  return Boolean((ultima?.motivo_rechazo || '').trim())
}

// Reprogramar no aparece en pendiente. Tras un rechazo, la solicitud vuelve
// a programado; las filas históricas en "por corregir" siguen reprogramables.
export function puedeReprogramarSolicitud(sol) {
  if (!sol) return false
  if (ESTADOS_REPROGRAMABLES.includes(sol.estado)) return true
  return rechazoReprogramacionPendiente(sol)
}

export function puedeReprogramarEstado(estado) {
  return ESTADOS_REPROGRAMABLES.includes(estado)
}

export const ESTADOS_CANCELABLES = ['pendiente', 'programado', 'por corregir', 'devuelta por recreacion']

export const ESTADOS_REPROGRAMACION_PENDIENTE = [
  'en reprogramacion comercial',
  'reprogramacion por aprobar',
]

export function puedeCancelarSolicitud(sol) {
  if (!sol) return false
  if (ESTADOS_REPROGRAMACION_PENDIENTE.includes(sol.estado)) return false
  if (sol.estado === 'cancelacion por aprobar' || sol.estado === 'cancelado') return false
  return ESTADOS_CANCELABLES.includes(sol.estado)
}

export function ocupaAgendaRecreador(estado) {
  return estado === 'programado' || estado === 'finalizado' || estado === 'cancelacion por aprobar'
}

export function ocupaHorasRecreador(estado) {
  return estado === 'programado' || estado === 'cancelacion por aprobar'
}

export function etiquetaEstado(estado, visible) {
  const key = visible || estado
  if (key === 'devuelta por recreacion' || key === 'congelada' || key === 'en revision del gestor') {
    return 'Por corregir'
  }
  return ESTADOS[key]?.label || key
}

export function pct(valor) {
  if (valor === null || valor === undefined) return '—'
  return `${Math.round(valor)}%`
}

export function rangoPeriodo(periodo) {
  const hoy = new Date()
  const y = hoy.getFullYear()
  const m = hoy.getMonth()
  if (!periodo || periodo === 'mes') {
    const desde = new Date(y, m, 1)
    const hasta = new Date(y, m + 1, 0)
    return { desde: ymd(desde), hasta: ymd(hasta), label: labelMes(desde) }
  }
  if (periodo === 'trimestre') {
    const inicioMes = Math.floor(m / 3) * 3
    const desde = new Date(y, inicioMes, 1)
    const hasta = new Date(y, inicioMes + 3, 0)
    return { desde: ymd(desde), hasta: ymd(hasta), label: 'Trimestre actual' }
  }
  const [yy, mm] = periodo.split('-').map(Number)
  const desde = new Date(yy, mm - 1, 1)
  const hasta = new Date(yy, mm, 0)
  return { desde: ymd(desde), hasta: ymd(hasta), label: labelMes(desde) }
}

export function opcionesPeriodo() {
  const hoy = new Date()
  const opts = [{ value: 'mes', label: labelMes(hoy) }]
  for (let i = 1; i <= 11; i += 1) {
    const d = new Date(hoy.getFullYear(), hoy.getMonth() + i, 1)
    opts.push({ value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: labelMes(d) })
  }
  for (let i = 1; i <= 5; i += 1) {
    const d = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1)
    opts.push({ value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: labelMes(d) })
  }
  opts.push({ value: 'trimestre', label: 'Trimestre actual' })
  return opts
}

function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function labelMes(d) {
  return d.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' })
}

export function iniciales(nombre) {
  if (!nombre) return '?'
  return nombre.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()
}
