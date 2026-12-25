import { useState } from 'react'
import CotizacionesView from './CotizacionesView'
import CotizadorTurismoView from './CotizadorTurismoView'
import HexagonPattern from './ui/HexagonPattern'

function SelectorModo({ modo, onElegir }) {
  return (
    <div className="mb-5 grid gap-3 md:grid-cols-2" data-testid="selector-cotizaciones">
      <button
        type="button"
        data-testid="cotizar-eventos"
        onClick={() => onElegir('eventos')}
        className={`rounded-2xl border p-5 text-left shadow-sm transition ${
          modo === 'eventos'
            ? 'border-[#1A6B3A] bg-white ring-2 ring-[#1A6B3A]/20'
            : 'border-[#E5E7EB] bg-white hover:border-[#1A6B3A]'
        }`}
      >
        <p className="text-xs font-bold uppercase tracking-wide text-[#1A6B3A]">Flujo actual</p>
        <h2 className="mt-1 text-lg font-bold">Cotizar eventos</h2>
        <p className="mt-1 text-sm text-slate-500">
          Radica y da seguimiento a las cotizaciones de eventos y servicios.
        </p>
      </button>
      <button
        type="button"
        data-testid="cotizar-plan-turistico"
        onClick={() => onElegir('turismo')}
        className="rounded-2xl border border-[#1A6B3A] bg-[#F0FDF4] p-5 text-left shadow-sm transition hover:bg-emerald-50"
      >
        <p className="text-xs font-bold uppercase tracking-wide text-[#16A34A]">Nuevo</p>
        <h2 className="mt-1 text-lg font-bold">Cotizar plan turístico</h2>
        <p className="mt-1 text-sm text-slate-600">
          Destino publicado, cupo del bus, categorías A, B, C y E, y PDF institucional.
        </p>
      </button>
    </div>
  )
}

export default function CotizacionesHub() {
  const [modo, setModo] = useState(null)

  if (modo === 'turismo') {
    return <CotizadorTurismoView onVolver={() => setModo(null)} />
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#F8FAFC] pb-28 text-[#0F172A]" data-testid="cotizaciones-hub">
      <div className="page-banner page-banner-cotizaciones relative mb-4 overflow-hidden">
        <HexagonPattern />
        <div className="relative z-10">
          <h1 className="text-2xl font-bold tracking-tight">Cotizaciones</h1>
          <p className="text-sm text-slate-500">Elige el tipo de cotización que vas a preparar.</p>
        </div>
      </div>

      <SelectorModo modo={modo} onElegir={setModo} />

      {modo === 'eventos' && (
        <>
          <button
            type="button"
            onClick={() => setModo(null)}
            className="mb-3 text-sm font-semibold text-[#1A6B3A]"
          >
            ← Volver a Cotizaciones
          </button>
          <CotizacionesView />
        </>
      )}
    </div>
  )
}
