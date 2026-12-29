export const MOTIVOS_DESASIGNACION = [
  'Incapacidad',
  'Permiso',
  'Reasignación a otro evento',
  'Otro',
]

export function puedeDesasignarRecreador(user) {
  return Boolean(user?.is_admin || user?.is_super_admin)
}

export function puedeVerAlertaSinRecreador(user) {
  return puedeDesasignarRecreador(user)
}

export function recreadoresAsignados(sol) {
  if (Array.isArray(sol?.recreadores_asignados) && sol.recreadores_asignados.length) {
    return sol.recreadores_asignados
  }
  if (sol?.recreador_id) {
    return [{
      id: sol.recreador_id,
      username: sol.recreador_username,
      full_name: sol.recreador_full_name,
    }]
  }
  return []
}

export function conteoAsignados(sol) {
  if (typeof sol?.recreadores_asignados_count === 'number') return sol.recreadores_asignados_count
  return recreadoresAsignados(sol).length
}

export function recreadoresFaltantes(sol) {
  if (typeof sol?.recreadores_faltantes === 'number') return sol.recreadores_faltantes
  const necesarios = Number(sol?.cantidad_recreadores || 0)
  return Math.max(0, necesarios - conteoAsignados(sol))
}

export function esAlertaSinRecreador(sol, user) {
  if (!puedeVerAlertaSinRecreador(user)) return false
  return Boolean(sol?.alerta_sin_recreador)
}

export function tieneFaltantesParciales(sol) {
  if (!sol || Boolean(sol?.alerta_sin_recreador)) return false
  if (sol.estado !== 'programado') return false
  const asignados = conteoAsignados(sol)
  const faltan = recreadoresFaltantes(sol)
  return asignados > 0 && faltan > 0
}

export function etiquetaFaltantes(sol) {
  const asignados = conteoAsignados(sol)
  const necesarios = Number(sol?.cantidad_recreadores || 0)
  const faltan = Math.max(0, necesarios - asignados)
  if (faltan <= 0) return ''
  if (faltan === 1) return `Falta 1 recreador (${asignados}/${necesarios})`
  return `Faltan ${faltan} recreadores (${asignados}/${necesarios})`
}

export function motivoAlerta(sol) {
  return String(sol?.alerta_sin_recreador_motivo || '').trim()
}
