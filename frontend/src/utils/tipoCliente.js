import { nombreEmpresaSinNit } from './empresa.js'
import { esSolicitudEntreAreas, nombreVisibleEntreAreas } from './entreAreas.js'

export const CARGO_SECRETARIA = 'Secretaria de Recreación'
export const CARGO_SECRETARIO = 'Secretario de Recreación'

function cargoNormalizado(user) {
  return String(user?.cargo || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
}

export function esSecretariaRecreacion(user) {
  const cargo = cargoNormalizado(user)
  return cargo === 'secretaria de recreacion' || cargo === 'secretario de recreacion'
}

export function puedeElegirTipoCliente(user) {
  return Boolean(user?.is_admin || user?.is_super_admin)
}

export function esSolicitantePersona(solOrTipo) {
  const tipo = typeof solOrTipo === 'string' ? solOrTipo : solOrTipo?.tipo_cliente
  return tipo === 'afiliado' || tipo === 'particular'
}

export function etiquetaTipoCliente(tipo) {
  if (tipo === 'afiliado') return 'Afiliado'
  if (tipo === 'particular') return 'Particular'
  return null
}

export function nombreVisibleSolicitud(sol) {
  if (esSolicitudEntreAreas(sol)) {
    return nombreVisibleEntreAreas(sol)
  }
  if (esSolicitantePersona(sol)) {
    return String(sol?.nombre_cliente || sol?.empresa || '').trim()
  }
  return nombreEmpresaSinNit(sol?.empresa)
}
