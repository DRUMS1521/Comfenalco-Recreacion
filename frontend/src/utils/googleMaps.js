/** URL de Google Maps: pin exacto si hay coordenadas; si no, búsqueda por dirección. */

export function tieneCoordenadas(latitud, longitud) {
  if (latitud === null || latitud === undefined || latitud === '') return false
  if (longitud === null || longitud === undefined || longitud === '') return false
  return Number.isFinite(Number(latitud)) && Number.isFinite(Number(longitud))
}

export function buildGoogleMapsUrl({ latitud, longitud, direccion, municipio } = {}) {
  if (tieneCoordenadas(latitud, longitud)) {
    return `https://www.google.com/maps/search/?api=1&query=${Number(latitud)},${Number(longitud)}`
  }
  const partes = [direccion, municipio, 'Tolima', 'Colombia'].filter((p) => String(p || '').trim())
  const query = partes.join(', ')
  if (!query) return 'https://www.google.com/maps'
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}
