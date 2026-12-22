/** Catálogo oficial (DANE) de los 47 municipios del Tolima, con Ibagué. */

export const MUNICIPIOS_TOLIMA = [
  'Ibagué',
  'Alpujarra',
  'Alvarado',
  'Ambalema',
  'Anzoátegui',
  'Armero Guayabal',
  'Ataco',
  'Cajamarca',
  'Carmen de Apicalá',
  'Casabianca',
  'Chaparral',
  'Coello',
  'Coyaima',
  'Cunday',
  'Dolores',
  'Espinal',
  'Falan',
  'Flandes',
  'Fresno',
  'Guamo',
  'Herveo',
  'Honda',
  'Icononzo',
  'Lérida',
  'Líbano',
  'Mariquita',
  'Melgar',
  'Murillo',
  'Natagaima',
  'Ortega',
  'Palocabildo',
  'Piedras',
  'Planadas',
  'Prado',
  'Purificación',
  'Rioblanco',
  'Roncesvalles',
  'Rovira',
  'Saldaña',
  'San Antonio',
  'San Luis',
  'Santa Isabel',
  'Suárez',
  'Valle de San Juan',
  'Venadillo',
  'Villahermosa',
  'Villarrica',
]

export function normalizarMunicipio(valor) {
  return String(valor || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export function municipioOficial(valor) {
  const clave = normalizarMunicipio(valor)
  if (!clave) return ''
  return MUNICIPIOS_TOLIMA.find((m) => normalizarMunicipio(m) === clave) || ''
}

export function esMunicipioTolima(valor) {
  return Boolean(municipioOficial(valor))
}

/** Centro aproximado del departamento, para el mapa cuando aún no hay municipio. */
export const CENTRO_TOLIMA = [4.4389, -75.2322]

/** Coordenadas aproximadas de la cabecera de cada municipio, para centrar el mapa sin red. */
export const COORDENADAS_CABECERA = {
  Ibagué: [4.4389, -75.2322],
  Alpujarra: [3.3917, -74.9331],
  Alvarado: [4.5664, -74.9533],
  Ambalema: [4.7831, -74.7636],
  Anzoátegui: [4.6306, -75.0936],
  'Armero Guayabal': [5.0308, -74.8847],
  Ataco: [3.5914, -75.3817],
  Cajamarca: [4.4397, -75.4281],
  'Carmen de Apicalá': [4.1478, -74.7200],
  Casabianca: [5.0797, -75.1206],
  Chaparral: [3.7239, -75.4836],
  Coello: [4.2886, -74.8972],
  Coyaima: [3.7981, -75.1947],
  Cunday: [4.0600, -74.6922],
  Dolores: [3.6717, -74.8028],
  Espinal: [4.1492, -74.8844],
  Falan: [5.1236, -74.9522],
  Flandes: [4.2900, -74.8161],
  Fresno: [5.1528, -75.0361],
  Guamo: [4.0308, -74.9700],
  Herveo: [5.0800, -75.1756],
  Honda: [5.2086, -74.7358],
  Icononzo: [4.1769, -74.5325],
  Lérida: [4.8625, -74.9097],
  Líbano: [4.9217, -75.0622],
  Mariquita: [5.1989, -74.8928],
  Melgar: [4.2047, -74.6408],
  Murillo: [4.8736, -75.1714],
  Natagaima: [3.6236, -75.0942],
  Ortega: [3.9361, -75.2217],
  Palocabildo: [5.1206, -75.0222],
  Piedras: [4.5431, -74.8781],
  Planadas: [3.1969, -75.6450],
  Prado: [3.7503, -74.9286],
  Purificación: [3.8586, -74.9319],
  Rioblanco: [3.5294, -75.6444],
  Roncesvalles: [4.0108, -75.3222],
  Rovira: [4.2392, -75.2397],
  Saldaña: [3.9292, -75.0156],
  'San Antonio': [3.9142, -75.4792],
  'San Luis': [4.1336, -75.0956],
  'Santa Isabel': [4.7139, -75.0981],
  Suárez: [4.0486, -74.8319],
  'Valle de San Juan': [4.1981, -75.1172],
  Venadillo: [4.7194, -74.9289],
  Villahermosa: [5.0306, -75.1167],
  Villarrica: [3.9350, -74.6003],
}

export function coordenadasMunicipio(nombre) {
  const oficial = municipioOficial(nombre)
  return COORDENADAS_CABECERA[oficial] || CENTRO_TOLIMA
}
