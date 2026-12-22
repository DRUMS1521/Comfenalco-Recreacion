import { ComparativaAntesAhora } from './HistorialReprogramacion'
import { formatPedidoEn, nombresRecreadores } from './fechas'
import { useState } from 'react'

function contarCambios(item) {
  if (!item) return 0
  let n = 0
  if (item.fecha_evento_anterior !== item.fecha_evento_nueva) n += 1
  if (
    item.hora_inicio_anterior !== item.hora_inicio_nueva
    || item.hora_fin_anterior !== item.hora_fin_nueva
  ) n += 1
  if (item.tipo_servicio_anterior !== item.tipo_servicio_nueva) n += 1
  return n
}

export default function ReprogramacionPendienteCard({
  solicitud: s,
  onVerDetalle,
  onAprobar,
  onRechazar,
}) {
  const lista = s.reprogramaciones || []
  const ultima = lista[lista.length - 1]
  const previas = lista.slice(0, -1)
  const [historialAbierto, setHistorialAbierto] = useState(false)
  const cambios = contarCambios(ultima)
  const nombres = nombresRecreadores(ultima?.recreadores_anteriores)
  const pedidoPor = ultima?.solicitado_por_nombre || s.promotor_nombre
  const cuando = formatPedidoEn(ultima?.created_at)

  return (
    <article className="bg-white border border-ink-200 border-l-4 border-l-accent-500 rounded-md shadow-sm overflow-hidden">
      <div className="px-4 sm:px-5 py-4 space-y-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-bold text-ink-900 text-base">{s.empresa}</h3>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-primary-600 text-white">
                Reprogramación por aprobar
              </span>
              {cambios > 0 && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-accent-500 text-ink-900">
                  {cambios} cambio{cambios !== 1 ? 's' : ''}
                </span>
              )}
            </div>
            {(pedidoPor || cuando) && (
              <p className="text-xs text-ink-500 mt-1">
                Pedido por {pedidoPor || 'comercial'}
                {cuando ? ` · ${cuando}` : ''}
              </p>
            )}
          </div>
        </div>

        {(ultima?.motivo || s.motivo_reprogramacion) && (
          <div className="flex items-start gap-2 rounded-md bg-[#fbf7ee] border-l-4 border-accent-500 px-3 py-2.5">
            <svg className="w-4 h-4 text-accent-700 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
            </svg>
            <p className="text-sm text-ink-800">{ultima?.motivo || s.motivo_reprogramacion}</p>
          </div>
        )}

        <ComparativaAntesAhora item={ultima} />

        {previas.length > 0 && (
          <div>
            <button
              type="button"
              className="text-xs font-semibold text-primary-800 hover:underline"
              onClick={() => setHistorialAbierto((v) => !v)}
            >
              {historialAbierto ? 'Ocultar historial anterior' : `Ver historial anterior (${previas.length})`}
            </button>
            {historialAbierto && (
              <div className="mt-2 space-y-3">
                {previas.map((h) => (
                  <div key={h.id} className="rounded-md border border-ink-100 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-ink-500 mb-2">Versión {h.version}</p>
                    <ComparativaAntesAhora item={h} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="px-4 sm:px-5 py-3 bg-[#f7f7f6] border-t border-ink-100 flex flex-col sm:flex-row sm:items-center gap-3">
        <p className="text-xs text-ink-600 flex items-center gap-1.5 flex-1 min-w-0">
          <svg className="w-3.5 h-3.5 text-ink-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
          {nombres.length
            ? `Antes estaba asignado: ${nombres.join(', ')}`
            : 'Sin recreador previo'}
        </p>
        <div className="flex flex-wrap gap-2 sm:justify-end">
          <button type="button" className="btn-secondary btn-sm" onClick={() => onVerDetalle(s)}>
            Ver detalle
          </button>
          <button
            type="button"
            className="btn-sm inline-flex items-center justify-center px-3 py-2 sm:py-1.5 rounded-md border border-red-200 text-red-700 bg-red-50 hover:bg-red-100 text-[11px] font-semibold"
            onClick={() => onRechazar(s)}
          >
            Rechazar
          </button>
          <button
            type="button"
            className="btn-sm inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-md bg-[#1a6b3a] text-white hover:bg-[#165830] text-[11px] font-semibold uppercase tracking-wider"
            onClick={() => onAprobar(s)}
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            Aprobar y reasignar
          </button>
        </div>
      </div>
    </article>
  )
}
