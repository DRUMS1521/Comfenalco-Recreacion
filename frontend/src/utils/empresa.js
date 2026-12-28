/**
 * Nombre visible de una empresa en calendarios y tarjetas.
 * Quita sufijos de NIT (con o sin número) sin alterar nombres válidos.
 */

const NIT_EN_PARENTESIS = /\s*\(\s*nit\b[:.\s-]*[\d.\-\s]*\)/gi
const NIT_CON_SEPARADOR = /\s*[-–—]\s*n(?:it)?\b[:.\s-]*(?:\d[\d.\-\s]*)?\s*$/i
const NIT_AL_FINAL = /\s+nit\b[:.\s-]*(?:\d[\d.\-\s]*)?\s*$/i

/** Recreación, Jefe de Mercadeo y Gestor Comercial ven el panel con datos sensibles. */
export function puedeVerDetalleEmpresas(user) {
  return Boolean(
    user?.is_admin
    || user?.is_super_admin
    || user?.is_jefe_mercadeo
    || user?.is_gestor
    || user?.cargo === 'Gestor Comercial',
  )
}

export function nombreEmpresaSinNit(valor) {
  const original = String(valor ?? '').trim()
  if (!original) return ''

  let nombre = original.replace(NIT_EN_PARENTESIS, '')
  nombre = nombre.replace(NIT_CON_SEPARADOR, '')
  nombre = nombre.replace(NIT_AL_FINAL, '')
  nombre = nombre.replace(/\s{2,}/g, ' ').replace(/[\s,;:]+$/g, '').trim()

  return nombre || original
}
