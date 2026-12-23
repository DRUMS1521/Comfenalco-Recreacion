/** Controles de vista del calendario comercial. */

export const VISTAS_CALENDARIO = [
  ['dia', 'Día'],
  ['semana', 'Semana'],
  ['mes', 'Mes'],
]

export function vistaInicialCalendario(rol) {
  return rol === 'jefe' ? 'dia' : 'mes'
}

/** Las pestañas internas duplican el menú lateral; en Calendario no se muestran. */
export function mostrarPestanasJefeMercadeo(tab) {
  return tab !== 'calendario'
}
