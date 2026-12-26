import { formatFechaCorta, formatPedidoEn } from './fechas'
import { etiquetaEstado } from './constants'

export default function CancelacionPendienteCard({
  solicitud: s,
  onRevisar,
  onRechazar,
}) {
  const pedidoPor = s.cancelacion_solicitada_por_nombre || s.promotor_nombre
  const cuando = formatPedidoEn(s.fecha_solicitud_cancelacion)
  const previo = etiquetaEstado(s.estado_previo_cancelacion)

  return (
    <article
      className="bg-white border border-[#FED7AA] rounded-md px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3"
      data-testid="cancelacion-pendiente-card"
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="font-semibold text-slate-900 text-sm">{s.empresa}</h3>
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[#C2410C] text-white">
            Cancelación por aprobar
          </span>
        </div>
        <p className="text-xs text-slate-500 mt-1">
          {s.tipo_servicio} · {formatFechaCorta(s.fecha_evento)}
          {previo ? ` · Estado previo: ${previo}` : ''}
          {pedidoPor ? ` · Pedido por ${pedidoPor}` : ''}
          {cuando ? ` · ${cuando}` : ''}
        </p>
        {s.motivo_cancelacion && (
          <p className="text-xs text-slate-600 mt-1">Motivo: {s.motivo_cancelacion}</p>
        )}
      </div>
      <div className="flex flex-wrap gap-2 sm:justify-end">
        {onRechazar && (
          <button
            type="button"
            className="btn-sm inline-flex items-center justify-center px-3 py-2 sm:py-1.5 rounded-md border border-red-200 text-red-700 bg-white hover:bg-red-50 text-[11px] font-semibold"
            onClick={() => onRechazar(s)}
          >
            Rechazar
          </button>
        )}
        <button
          type="button"
          className="btn-sm inline-flex items-center justify-center px-3 py-2 sm:py-1.5 rounded-md bg-[#1a6b3a] text-white hover:bg-[#165830] text-[11px] font-semibold uppercase tracking-wider"
          onClick={() => onRevisar(s)}
        >
          Revisar cancelación
        </button>
      </div>
    </article>
  )
}
