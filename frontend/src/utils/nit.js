/** Validación de NIT colombiano: dígitos reales, con puntos, guion y dígito de verificación. */

export function nitSoloDigitos(valor) {
  return String(valor || '').replace(/\D/g, '')
}

export function validarNit(valor) {
  const raw = String(valor || '').trim()
  if (!raw) return 'Indica el NIT de la empresa'
  if (!/^[\d.\-\s]+$/.test(raw)) return 'El NIT solo puede tener números, puntos y guion'
  const digitos = nitSoloDigitos(raw)
  if (digitos.length < 6 || digitos.length > 12) {
    return 'El NIT debe tener entre 6 y 12 dígitos, por ejemplo 900123456-7'
  }
  return ''
}
