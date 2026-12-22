import { buildGoogleMapsUrl, tieneCoordenadas } from '../utils/googleMaps'

export default function AbrirEnGoogleMaps({
  latitud,
  longitud,
  direccion,
  municipio,
  className = '',
}) {
  if (!direccion && !tieneCoordenadas(latitud, longitud)) {
    return null
  }
  const href = buildGoogleMapsUrl({ latitud, longitud, direccion, municipio })
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-1.5 text-xs font-semibold text-primary-800 hover:text-primary-900 underline-offset-2 hover:underline ${className}`}
    >
      <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
          d="M17.657 16.657L13.414 20.9a2 2 0 01-2.828 0l-4.243-4.243a8 8 0 1111.314 0z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
      Abrir en Google Maps
    </a>
  )
}
