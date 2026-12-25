/** Anchos fijos del Cronograma Semanal: recreador sticky + 7 días iguales. */

export const CRONOGRAMA_DIAS = 7
export const CRONOGRAMA_COL_RECREADOR_MOVIL = 156
export const CRONOGRAMA_COL_RECREADOR_ESCRITORIO = 190
export const CRONOGRAMA_COL_DIA_MOVIL = 180
export const CRONOGRAMA_COL_DIA_ESCRITORIO = 190

export function anchosColumnasDias(escritorio = false) {
  const ancho = escritorio ? CRONOGRAMA_COL_DIA_ESCRITORIO : CRONOGRAMA_COL_DIA_MOVIL
  return Array.from({ length: CRONOGRAMA_DIAS }, () => ancho)
}

export function columnasDiasUniformes(anchos, toleranciaPx = 1) {
  if (!Array.isArray(anchos) || anchos.length !== CRONOGRAMA_DIAS) return false
  const min = Math.min(...anchos)
  const max = Math.max(...anchos)
  return max - min <= toleranciaPx
}
