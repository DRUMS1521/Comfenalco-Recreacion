export const ESTADOS = {
  'en validacion comercial': { label: 'En validación comercial', corto: 'En validación', cls: 'border-violet-500 text-violet-800', chip: 'bg-violet-600 text-white', color: '#7c3aed' },
  pendiente: { label: 'Pendiente Recreación', corto: 'Pendiente', cls: 'border-yellow-500 text-yellow-800', chip: 'bg-yellow-500 text-ink-900', color: '#ca8a04' },
  programado: { label: 'Programado', corto: 'Programado', cls: 'border-blue-600 text-blue-800', chip: 'bg-blue-600 text-white', color: '#2563eb' },
  'por corregir': { label: 'Por corregir', corto: 'Por corregir', cls: 'border-orange-500 text-orange-800', chip: 'bg-orange-500 text-white', color: '#ea580c' },
  'devuelta por recreacion': { label: 'Por corregir', corto: 'Por corregir', cls: 'border-orange-500 text-orange-800', chip: 'bg-orange-500 text-white', color: '#ea580c' },
  'en revision del gestor': { label: 'Por corregir', corto: 'Por corregir', cls: 'border-orange-500 text-orange-800', chip: 'bg-orange-500 text-white', color: '#ea580c' },
  finalizado: { label: 'Finalizada', corto: 'Finalizada', cls: 'border-primary-700 text-primary-800', chip: 'bg-primary-800 text-white', color: '#165830' },
  interno: { label: 'Interno', corto: 'Interno', cls: 'border-accent-600 text-accent-800', chip: 'bg-accent-600 text-white', color: '#b8935f' },
  'en reprogramacion comercial': { label: 'En reprogramación comercial', corto: 'Reprogramación', cls: 'border-accent-600 text-accent-800', chip: 'bg-accent-600 text-white', color: '#b8935f' },
  'reprogramacion por aprobar': { label: 'Reprogramación por aprobar', corto: 'Reprog. Recreación', cls: 'border-blue-600 text-blue-800', chip: 'bg-blue-700 text-white', color: '#1d4ed8' },
}

export const ESTADOS_FILTRO = [
  'en validacion comercial',
  'pendiente',
  'programado',
  'por corregir',
  'devuelta por recreacion',
  'en reprogramacion comercial',
  'reprogramacion por aprobar',
  'finalizado',
]

// Colores fijos por TIPO de solicitud. Nunca por empresa.
export const COLOR_TIPO = {
  'Pausa Activa': '#134527',
  'Cardio Rumba': '#27a060',
  'Recreación Corporativa': '#86d5ab',
  'Carrera de Observación': '#cdac70',
  'Dance Ball Fit': '#2563eb',
  'Rumba Kids': '#f97316',
  'Rumba Dorada': '#7c3aed',
  Otro: '#6b6b63',
  'Programa interno': '#b8935f',
}

export function colorTipo(tipo) {
  return COLOR_TIPO[tipo] || '#4f4f48'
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

// Reprogramar no aparece en pendiente. Tras un rechazo de reprogramación,
// la solicitud queda en "por corregir" y se puede proponer otra fecha.
export function puedeReprogramarSolicitud(sol) {
  if (!sol) return false
  if (ESTADOS_REPROGRAMABLES.includes(sol.estado)) return true
  return rechazoReprogramacionPendiente(sol)
}

export function puedeReprogramarEstado(estado) {
  return ESTADOS_REPROGRAMABLES.includes(estado)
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
