const PREFIJO = 'asistente_'

export const CLAVES_CHAT_BASE = [
  'asistente_chat',
  'asistente_ctx',
  'asistente_modo',
  'asistente_visto',
  'asistente_feedback',
]

export function rolDeUsuario(user) {
  if (!user) return 'anon'
  if (user.cargo) return String(user.cargo)
  if (user.is_super_admin) return 'super_admin'
  if (user.is_admin) return 'admin'
  if (user.is_recreador) return 'recreador'
  if (user.is_cotizador) return 'cotizador'
  if (user.is_jefe_mercadeo) return 'jefe_mercadeo'
  if (user.is_gestor) return 'gestor'
  if (user.is_promotor) return 'promotor'
  return 'usuario'
}

export function clavesChat(user) {
  const id = user?.id ?? 'anon'
  const rol = rolDeUsuario(user).replace(/\s+/g, '_').toLowerCase()
  const sufijo = `${id}_${rol}`
  return {
    chat: `asistente_chat_${sufijo}`,
    ctx: `asistente_ctx_${sufijo}`,
    modo: `asistente_modo_${sufijo}`,
    visto: `asistente_visto_${sufijo}`,
    feedback: `asistente_feedback_${sufijo}`,
  }
}

/** Borra el historial de Tommy (claves viejas y las aisladas por usuario). */
export function limpiarChatTommy() {
  if (typeof sessionStorage === 'undefined') return
  const aBorrar = []
  for (let i = 0; i < sessionStorage.length; i += 1) {
    const clave = sessionStorage.key(i)
    if (clave && clave.startsWith(PREFIJO)) aBorrar.push(clave)
  }
  aBorrar.forEach((clave) => sessionStorage.removeItem(clave))
}
