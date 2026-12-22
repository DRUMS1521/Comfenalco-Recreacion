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
