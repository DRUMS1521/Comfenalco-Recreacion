import { formatFechaCorta, formatPedidoEn } from './fechas'
import {
  CLASE_TARJETA_CLICKEABLE,
  detenerPropagacion,
  manejarTeclaFila,
} from '../utils/filaClickeable'

export default function ReprogramacionPendienteCard({
  solicitud: s,
  onRevisar,
  onRechazar,
}) {
  const lista = s.reprogramaciones || []
  const ultima = lista[lista.length - 1]
  const pedidoPor = ultima?.solicitado_por_nombre || s.promotor_nombre
  const cuando = formatPedidoEn(ultima?.created_at)
  const resumenFecha = ultima?.fecha_evento_anterior && ultima?.fecha_evento_nueva
    && ultima.fecha_evento_anterior !== ultima.fecha_evento_nueva
    ? `${formatFechaCorta(ultima.fecha_evento_anterior)} → ${formatFechaCorta(ultima.fecha_evento_nueva)}`
    : (ultima?.fecha_evento_nueva ? formatFechaCorta(ultima.fecha_evento_nueva) : null)
  const motivo = ultima?.motivo || s.motivo_reprogramacion

  const abrir = () => onRevisar?.(s)

  return (
    <article
      data-testid="reprogramacion-pendiente-card"
      className={`bg-[#FFFBEB] dark:bg-amber-500/15 border border-[#FDE68A] dark:border-amber-400/35 border-l-4 border-l-[#D97706] dark:border-l-amber-500 rounded-md px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3 ${onRevisar ? CLASE_TARJETA_CLICKEABLE : ''}`}
      tabIndex={onRevisar ? 0 : undefined}
      aria-label={onRevisar ? `Revisar reprogramación de ${s.empresa}` : undefined}
      onClick={onRevisar ? abrir : undefined}
      onKeyDown={onRevisar ? manejarTeclaFila(abrir) : undefined}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="font-semibold text-[#78350F] dark:text-amber-200 text-sm">{s.empresa}</h3>
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[#B45309] text-white">
            Reprogramación por aprobar
          </span>
        </div>
        <p className="text-xs text-[#92400E] dark:text-amber-300 mt-1">
          {resumenFecha ? `Cambio de fecha: ${resumenFecha}` : 'Cambio de programación'}
          {pedidoPor ? ` · Pedido por ${pedidoPor}` : ''}
          {cuando ? ` · ${cuando}` : ''}
        </p>
        {motivo && (
          <p className="text-xs text-[#92400E] dark:text-amber-300 mt-1">{motivo}</p>
        )}
      </div>
      <div className="flex flex-wrap gap-2 sm:justify-end">
        {onRechazar && (
          <button
            type="button"
            className="btn-sm inline-flex items-center justify-center px-3 py-2 sm:py-1.5 rounded-md border border-red-200 text-red-700 bg-white hover:bg-red-50 text-[11px] font-semibold"
            onClick={detenerPropagacion(() => onRechazar(s))}
          >
            Rechazar
          </button>
        )}
        <button
          type="button"
          className="btn-sm inline-flex items-center justify-center px-3 py-2 sm:py-1.5 rounded-md bg-[#1a6b3a] text-white hover:bg-[#165830] text-[11px] font-semibold uppercase tracking-wider"
          onClick={detenerPropagacion(() => onRevisar(s))}
        >
          Revisar reprogramación
        </button>
      </div>
    </article>
  )
}
