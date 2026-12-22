/** Validación de celular colombiano: 10 dígitos que empiezan por 3. */

export function celularSoloDigitos(valor) {
  return String(valor || '').replace(/\D/g, '')
}

export function formatCelular(valor) {
  let digitos = celularSoloDigitos(valor)
  if (digitos.startsWith('57') && digitos.length === 12) digitos = digitos.slice(2)
  if (digitos.length === 10) return `${digitos.slice(0, 3)} ${digitos.slice(3, 6)} ${digitos.slice(6)}`
  return String(valor || '').trim()
}

export function validarCelular(valor) {
  const raw = String(valor || '').trim()
  if (!raw) return 'Indica el celular de contacto'
  if (!/^[\d\s+\-()]+$/.test(raw)) {
    return 'El celular solo puede tener números, espacios, +, guion o paréntesis'
  }
  let digitos = celularSoloDigitos(raw)
  if (digitos.startsWith('57') && digitos.length === 12) digitos = digitos.slice(2)
  if (digitos.length !== 10 || !digitos.startsWith('3')) {
    return 'El celular debe tener 10 dígitos y empezar por 3, por ejemplo 3001234567'
  }
  return ''
}
