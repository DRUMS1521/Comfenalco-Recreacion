/** Estilo estándar de botones Cancelar / Sí, cancelar en modales. */
export const BTN_CANCEL =
  'btn-cancel inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#DC2626] hover:bg-[#B91C1C] active:bg-[#991B1B] border border-[#DC2626] hover:border-[#B91C1C] text-white font-semibold disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-[#DC2626]/30'

/** Acción segura en diálogos de advertencia (p. ej. Seguir editando). */
export const BTN_KEEP =
  'btn-keep inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#1A6B3A] hover:bg-[#14532D] active:bg-[#14532D] border border-[#1A6B3A] hover:border-[#14532D] text-white font-semibold disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-[#1A6B3A]/30'

const ETIQUETAS_NO_CANCELAR = new Set([
  'seguir editando',
  'volver',
  'mantener',
  'cerrar',
])

export function esEtiquetaCancelar(label) {
  const texto = String(label || '').trim().toLowerCase()
  if (!texto || ETIQUETAS_NO_CANCELAR.has(texto)) return false
  return (
    texto === 'cancelar'
    || texto.includes('cancelar')
    || texto.includes('cancelación')
    || texto.includes('cancelacion')
  )
}
