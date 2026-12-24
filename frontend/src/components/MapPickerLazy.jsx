import { lazy, Suspense } from 'react'

// Leaflet (JS + CSS) solo se descarga cuando el selector de mapa se monta.
const MapPicker = lazy(() => import('./MapPicker'))

function MapPickerFallback() {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Cargando mapa">
      <div className="h-10 rounded-md bg-[#F8FAFC] border border-ink-200 animate-pulse" />
      <div className="w-full h-52 sm:h-60 rounded-md border border-ink-200 bg-[#F8FAFC] flex items-center justify-center">
        <div className="flex flex-col items-center gap-2">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-[#1A6B3A]/20 border-t-[#1A6B3A]" />
          <p className="text-xs font-medium text-[#1A6B3A]">Cargando mapa…</p>
        </div>
      </div>
    </div>
  )
}

export default function MapPickerLazy(props) {
  return (
    <Suspense fallback={<MapPickerFallback />}>
      <MapPicker {...props} />
    </Suspense>
  )
}
