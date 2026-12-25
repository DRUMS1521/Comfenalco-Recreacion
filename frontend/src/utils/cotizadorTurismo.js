export const CAPACIDAD_BUS = 40

export const TIPOS_COMPRA = [
  {
    id: 'individual',
    nombre: 'Individual',
    descripcion: 'Cupos sueltos para una persona o un grupo pequeño.',
    capacidad_sugerida: 2,
  },
  {
    id: 'medio_bus',
    nombre: 'Medio bus',
    descripcion: 'Capacidad referencial de medio bus turístico.',
    capacidad_sugerida: 20,
  },
  {
    id: 'bus_completo',
    nombre: 'Bus completo',
    descripcion: 'Un bus turístico de 40 puestos.',
    capacidad_sugerida: 40,
  },
  {
    id: 'grupo_grande',
    nombre: 'Grupo grande',
    descripcion: 'Más de un bus. La capacidad es referencial y editable.',
    capacidad_sugerida: 60,
  },
]

export function busesOcupados(totalPersonas, capacidadBus = CAPACIDAD_BUS) {
  const personas = Math.max(0, Number(totalPersonas) || 0)
  const capacidad = Math.max(1, Number(capacidadBus) || CAPACIDAD_BUS)
  if (!personas) return 0
  return Math.ceil(personas / capacidad)
}

export function sumaCategorias({ pax_a = 0, pax_b = 0, pax_c = 0, pax_e = 0 } = {}) {
  return (Number(pax_a) || 0) + (Number(pax_b) || 0) + (Number(pax_c) || 0) + (Number(pax_e) || 0)
}

export function diferenciaCategorias(totalPersonas, categorias) {
  return (Number(totalPersonas) || 0) - sumaCategorias(categorias)
}

export function calcularTotales(destino, categorias, ninos = 0) {
  const tarifas = destino?.tarifas || {}
  const subA = (Number(tarifas.A) || 0) * (Number(categorias.pax_a) || 0)
  const subB = (Number(tarifas.B) || 0) * (Number(categorias.pax_b) || 0)
  const subC = (Number(tarifas.C) || 0) * (Number(categorias.pax_c) || 0)
  const subE = (Number(tarifas.E) || 0) * (Number(categorias.pax_e) || 0)
  const subSeguro = (Number(tarifas.seguro_nino) || 0) * (Number(ninos) || 0)
  return {
    subA, subB, subC, subE, subSeguro,
    total: subA + subB + subC + subE + subSeguro,
  }
}

export function asientosIluminados(totalPersonas, capacidadBus = CAPACIDAD_BUS) {
  const capacidad = Math.max(1, Number(capacidadBus) || CAPACIDAD_BUS)
  const personas = Math.max(0, Number(totalPersonas) || 0)
  const buses = Math.max(1, busesOcupados(personas, capacidad) || 1)
  return Array.from({ length: buses }, (_, busIdx) => {
    const inicio = busIdx * capacidad
    const ocupados = Math.max(0, Math.min(capacidad, personas - inicio))
    return { bus: busIdx + 1, ocupados, capacidad }
  })
}

export const money = (n) => (
  n == null || n === ''
    ? '—'
    : `$ ${Number(n).toLocaleString('es-CO', { maximumFractionDigits: 0 })}`
)

export function fotoDestino(slug) {
  return slug ? `/turismo/${slug}.jpg` : ''
}

export function tarifaDesde(destino) {
  const tarifas = destino?.tarifas || {}
  const valores = ['A', 'B', 'C', 'E'].map((k) => Number(tarifas[k]) || 0).filter((n) => n > 0)
  return valores.length ? Math.min(...valores) : 0
}
