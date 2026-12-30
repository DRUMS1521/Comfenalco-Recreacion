export const MSG_PASSWORD_NO_COINCIDEN = 'Las contraseñas no coinciden'
export const MSG_PASSWORD_MINIMA = 'La contraseña debe tener mínimo 6 caracteres'
export const PASSWORD_MIN_LENGTH = 6

export function errorPasswordMinima(password, { obligatorio = true } = {}) {
  const valor = password || ''
  if (!valor) return obligatorio ? 'Indica la contraseña' : ''
  if (valor.length < PASSWORD_MIN_LENGTH) return MSG_PASSWORD_MINIMA
  return ''
}

export function errorConfirmacionPassword(password, confirm, { obligatorio = true } = {}) {
  const a = password || ''
  const b = confirm || ''
  if (!obligatorio && !a && !b) return ''
  if (!a || !b || a !== b) return MSG_PASSWORD_NO_COINCIDEN
  return ''
}
