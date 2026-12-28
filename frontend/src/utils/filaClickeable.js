export const CLASE_FILA_CLICKEABLE =
  'cursor-pointer transition-colors duration-150 hover:bg-slate-50/90 focus-visible:bg-emerald-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1A6B3A]/30'

export const CLASE_TARJETA_CLICKEABLE =
  'cursor-pointer transition-colors duration-150 hover:bg-emerald-50/40 focus-visible:bg-emerald-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A6B3A]/30'

export function detenerPropagacion(handler) {
  return (event) => {
    event.stopPropagation()
    if (typeof handler === 'function') handler(event)
  }
}

export function manejarTeclaFila(handler) {
  return (event) => {
    if (event.target !== event.currentTarget) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      handler(event)
    }
  }
}
