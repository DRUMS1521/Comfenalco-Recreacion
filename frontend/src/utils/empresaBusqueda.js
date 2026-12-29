/** Búsqueda de empresas por nombre (sin tildes) o NIT (sin puntos, guiones ni espacios). */

export function normalizarTextoBusqueda(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
}

export function nitSoloDigitos(valor) {
  return String(valor || '').replace(/\D/g, '')
}

export function empresaCoincideBusqueda(empresa, termino) {
  const q = normalizarTextoBusqueda(termino)
  if (!q) return true
  const nombre = normalizarTextoBusqueda(empresa?.nombre)
  if (nombre.includes(q)) return true
  const nit = String(empresa?.nit || '')
  if (normalizarTextoBusqueda(nit).includes(q)) return true
  const qDigitos = nitSoloDigitos(termino)
  const nitDigitos = nitSoloDigitos(nit)
  return Boolean(qDigitos && nitDigitos.includes(qDigitos))
}
