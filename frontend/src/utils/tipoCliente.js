import { nombreEmpresaSinNit } from './empresa.js'

export const CARGO_SECRETARIA = 'Secretaria de Recreación'

export function esSecretariaRecreacion(user) {
  const cargo = String(user?.cargo || '').trim()
  return cargo === CARGO_SECRETARIA || cargo === 'Secretaría de Recreación'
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
  if (esSolicitantePersona(sol)) {
    return String(sol?.nombre_cliente || sol?.empresa || '').trim()
  }
  return nombreEmpresaSinNit(sol?.empresa)
}
