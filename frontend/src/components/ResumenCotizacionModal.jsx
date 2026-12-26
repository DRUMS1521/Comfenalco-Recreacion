import { useState } from 'react'
import {
  etiquetaId,
  etiquetaParticipantes,
  fechaEs,
  lineasResumen,
  tonoEstado,
  valorCotizado,
} from '../utils/cotizacionesHub'
import ModalOverlay from './ui/ModalOverlay'

function MiniaturaDestino({ item }) {
  const [fallo, setFallo] = useState(false)
  if (item.tipo !== 'turismo') return null
  if (item.foto && !fallo) {
    return (
      <img
        src={item.foto}
        alt={item.titulo || 'Destino turístico'}
        className="h-14 w-14 shrink-0 rounded-xl object-cover"
        onError={() => setFallo(true)}
      />
    )
  }
  return (
    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#0F4C29] text-[11px] font-bold text-white">
      PT
    </div>
  )
}

function ChipTipo({ tipo }) {
  if (tipo === 'turismo') {
    return (
      <span className="inline-flex rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#166534]">
        Plan Turístico
      </span>
    )
  }
  return (
    <span className="inline-flex rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[11px] font-semibold text-[#3730A3]">
      Evento
    </span>
  )
}

function ChipEstado({ item }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0F172A]">
      <span className={`h-2 w-2 rounded-full ${tonoEstado(item.estado)}`} />
      {item.estado_label}
    </span>
  )
}

function BloqueClave({ label, children, destacado = false }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
      <div className={`mt-1 text-sm font-semibold ${destacado ? 'tabular-nums text-[#1A6B3A]' : 'text-[#0F172A]'}`}>
        {children}
      </div>
    </div>
  )
}

export default function ResumenCotizacionModal({
  item,
  onClose,
  onIrCotizacion,
  onVerPdf,
}) {
  if (!item) return null
  const resumen = lineasResumen(item)
  const esTurismo = item.tipo === 'turismo'

  return (
    <ModalOverlay
      onClose={onClose}
      labelledBy="resumen-cotizacion-titulo"
      className="!bg-slate-900/40 !backdrop-blur-[2px]"
    >
      {({ requestClose }) => (
        <div
          className="modal-card w-full !max-w-lg overflow-hidden rounded-2xl bg-white shadow-xl"
          data-testid="modal-resumen-cotizacion"
        >
          <div className={`h-1.5 bg-gradient-to-r ${esTurismo ? 'from-[#1A6B3A] to-[#16A34A]' : 'from-[#312E81] to-[#1A6B3A]'}`} />
          <div className="flex items-start justify-between gap-3 px-4 pb-3 pt-4 sm:px-5">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <ChipTipo tipo={item.tipo} />
                <ChipEstado item={item} />
                {etiquetaId(item) && (
                  <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-slate-600" data-testid="modal-id-cotizacion">
                    {etiquetaId(item)}
                  </span>
                )}
              </div>
              <div className="mt-3 flex items-start gap-3">
                <MiniaturaDestino item={item} />
                <div className="min-w-0">
                  <h3 id="resumen-cotizacion-titulo" className="break-words text-lg font-extrabold tracking-tight text-[#0F172A]">
                    {item.titulo}
                  </h3>
                  <p className="mt-0.5 break-words text-xs font-semibold text-slate-500">
                    {item.consecutivo}{etiquetaId(item) ? ` · ${etiquetaId(item)}` : ''}
                  </p>
                  <p className="break-words text-sm text-slate-600">{item.cliente}</p>
                </div>
              </div>
            </div>
            <button
              type="button"
              aria-label="Cerrar resumen"
              data-testid="btn-cerrar-resumen-x"
              onClick={requestClose}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#0F172A]"
            >
              ✕
            </button>
          </div>

          <div className="space-y-3 px-4 pb-4 sm:px-5">
            <div className="grid grid-cols-2 gap-2.5">
              <BloqueClave label="Valor cotizado" destacado>
                {valorCotizado(item)}
              </BloqueClave>
              <BloqueClave label="Participantes">
                {etiquetaParticipantes(item)}
              </BloqueClave>
              <BloqueClave label="Fecha de registro">
                {fechaEs(item.fecha)}
              </BloqueClave>
              <BloqueClave label="Estado actual">
                {item.estado_label}
              </BloqueClave>
            </div>

            {resumen.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5" data-testid="resumen-contextual">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Resumen</p>
                <ul className="mt-1 space-y-0.5 text-sm text-slate-600">
                  {resumen.map((linea) => (
                    <li key={linea} className="break-words">{linea}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <button
              type="button"
              data-testid="btn-cerrar-resumen"
              onClick={requestClose}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-[#0F172A] hover:bg-slate-50"
            >
              Cerrar
            </button>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {esTurismo && onVerPdf && (
              <button
                type="button"
                data-testid="btn-pdf-resumen"
                onClick={() => onVerPdf(item)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-[#0F172A] hover:bg-slate-50"
              >
                Ver PDF
              </button>
            )}
            <button
              type="button"
              data-testid="btn-ir-cotizacion"
              onClick={() => onIrCotizacion(item)}
              className="rounded-lg bg-[#1A6B3A] px-3.5 py-2 text-sm font-bold text-white hover:bg-[#155c31]"
            >
              Ir a la cotización →
            </button>
            </div>
          </div>
        </div>
      )}
    </ModalOverlay>
  )
}
