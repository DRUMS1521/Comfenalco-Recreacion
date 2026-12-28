const ESTADOS_PENDIENTES_LOTE = new Set(['pendiente', 'en validacion comercial'])
const ESTADOS_PROGRAMADOS = new Set(['programado', 'finalizado'])

export function esFechaPendienteDeLote(solicitud) {
  return Boolean(solicitud?.lote_id) && ESTADOS_PENDIENTES_LOTE.has(solicitud.estado)
}

export function agruparSolicitudesLote(items, { estados } = {}) {
  const permitidos = estados ? new Set(estados) : ESTADOS_PENDIENTES_LOTE
  const grupos = new Map()
  const sueltas = []
  ;(items || []).forEach((sol) => {
    if (sol?.lote_id && permitidos.has(sol.estado)) {
      if (!grupos.has(sol.lote_id)) grupos.set(sol.lote_id, [])
      grupos.get(sol.lote_id).push(sol)
    } else {
      sueltas.push(sol)
    }
  })
  const agrupadas = [...grupos.entries()].map(([loteId, hijas]) => {
    const ordenadas = [...hijas].sort((a, b) => String(a.fecha_evento).localeCompare(String(b.fecha_evento)))
    const primera = ordenadas[0]
    const ultima = ordenadas[ordenadas.length - 1]
    const programadas = 0
    return {
      esLote: true,
      id: `lote-${loteId}`,
      lote_id: loteId,
      lote_codigo: primera.lote_codigo,
      empresa: primera.empresa,
      tipo_servicio: primera.tipo_servicio,
      tipo_cliente: primera.tipo_cliente,
      ciudad: primera.ciudad,
      estado: primera.estado,
      hora_inicio: primera.hora_inicio,
      hora_fin: primera.hora_fin,
      user_id: primera.user_id,
      user_full_name: primera.user_full_name,
      promotor_nombre: primera.promotor_nombre,
      fecha_evento: primera.fecha_evento,
      fecha_hasta: ultima.fecha_evento,
      total_fechas: ordenadas.length,
      pendientes: ordenadas.length,
      programadas,
      hijas: ordenadas,
    }
  })
  return [...agrupadas, ...sueltas]
}

export function loteDesdeApi(lote) {
  return {
    esLote: true,
    id: `lote-${lote.id}`,
    lote_id: lote.id,
    lote_codigo: lote.codigo,
    empresa: lote.empresa || lote.empresa_manual,
    tipo_servicio: lote.tipo_servicio || lote.actividad,
    tipo_cliente: lote.tipo_cliente,
    ciudad: lote.municipio,
    estado: lote.estado,
    hora_inicio: lote.hora_inicio_base,
    hora_fin: lote.hora_fin_base,
    fecha_evento: lote.primera_fecha,
    fecha_hasta: lote.ultima_fecha,
    patron_recurrencia: lote.patron_recurrencia,
    total_fechas: lote.total_fechas,
    pendientes: (lote.pendientes || 0) + (lote.pendientes_gestor || 0),
    programadas: lote.programadas || 0,
    pendientes_gestor: lote.pendientes_gestor || 0,
    contacto: lote.contacto,
    telefono_email: lote.telefono_email,
    direccion: lote.direccion,
  }
}

export function loteTienePendientesBandeja(lote, rol) {
  if (!lote) return false
  if (rol === 'gestor') return (lote.pendientes_gestor || 0) > 0
  if (rol === 'secretaria') return (lote.pendientes || 0) > 0
  return ((lote.pendientes || 0) + (lote.pendientes_gestor || 0)) > 0
}

export { ESTADOS_PENDIENTES_LOTE, ESTADOS_PROGRAMADOS }
