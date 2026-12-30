/** Roles de Solicitante de Área y acceso a cotizaciones. */

export const CARGOS_SOLICITANTES_AREA = [
  'Coordinador de Deportes',
  'Turismo',
  'Cotizaciones Recreación',
  'Escuelas Deportivas',
]

export const CARGO_COTIZACIONES_RECREACION = 'Cotizaciones Recreación'
export const CARGO_COORDINADOR_DEPORTES = 'Coordinador de Deportes'

export function esSolicitanteArea(user) {
  if (!user) return false
  if (user.is_admin || user.is_super_admin) return false
  if (user.is_promotor || user.is_gestor || user.is_jefe_mercadeo || user.is_recreador || user.is_cotizador) {
    return false
  }
  if (user.is_solicitante_area) return true
  return CARGOS_SOLICITANTES_AREA.includes(String(user.cargo || '').trim())
}

export function esCotizacionesRecreacion(user) {
  return esSolicitanteArea(user) && String(user?.cargo || '').trim() === CARGO_COTIZACIONES_RECREACION
}

export function esCoordinadorDeportes(user) {
  return esSolicitanteArea(user) && String(user?.cargo || '').trim() === CARGO_COORDINADOR_DEPORTES
}

export function puedeVerCotizaciones(user) {
  if (!user) return false
  return Boolean(
    user.is_admin
    || user.is_super_admin
    || user.is_promotor
    || user.is_gestor
    || user.is_jefe_mercadeo
    || user.is_cotizador
    || esCotizacionesRecreacion(user),
  )
}

export function puedeVerMapa2d(user) {
  if (!user) return false
  return Boolean(user.is_admin || user.is_super_admin)
}

export function puedeOperarCotizacionesInternas(user) {
  if (!user) return false
  return Boolean(
    user.is_admin
    || user.is_super_admin
    || user.is_cotizador
    || esCotizacionesRecreacion(user),
  )
}
