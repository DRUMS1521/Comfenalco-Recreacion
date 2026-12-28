import { formatHora } from '../utils/timeFormat'
import { formatFechaCorta } from '../comercial/fechas'
import {
  CLASE_TARJETA_CLICKEABLE,
  detenerPropagacion,
  manejarTeclaFila,
} from '../utils/filaClickeable'

export default function LoteMasivaCard({
  lote,
  accionLabel,
  onAccion,
  compact = false,
}) {
  const total = lote.total_fechas || 0
  const programadas = lote.programadas || 0
  const pct = total ? Math.round((programadas / total) * 100) : 0
  const rango = lote.fecha_hasta && lote.fecha_hasta !== lote.fecha_evento
    ? `${formatFechaCorta(lote.fecha_evento)} – ${formatFechaCorta(lote.fecha_hasta)}`
    : formatFechaCorta(lote.fecha_evento)
  const clickable = Boolean(onAccion)
  const abrir = () => onAccion(lote)

  return (
    <div
      className={`rounded-md border border-[#E5E7EB] bg-white p-3 sm:p-4 ${clickable ? CLASE_TARJETA_CLICKEABLE : ''}`}
      data-testid={`lote-card-${lote.lote_id}`}
      tabIndex={clickable ? 0 : undefined}
      aria-label={clickable ? `${accionLabel || 'Abrir'} lote de ${lote.empresa}` : undefined}
      onClick={clickable ? abrir : undefined}
      onKeyDown={clickable ? manejarTeclaFila(abrir) : undefined}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-[#1A6B3A] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
              Masiva
            </span>
            <span className="text-xs font-semibold text-[#1A6B3A]">{lote.lote_codigo}</span>
          </div>
          <p className="mt-1.5 text-sm font-semibold text-[#111827] truncate">{lote.empresa}</p>
          <p className="text-xs text-[#64748B] truncate">{lote.tipo_servicio}</p>
          <p className="mt-1 text-xs text-[#334155]">
            {lote.patron_recurrencia || `${total} fechas`}
            {rango ? ` · ${rango}` : ''}
            {lote.hora_inicio ? ` · ${formatHora(lote.hora_inicio)}` : ''}
          </p>
        </div>
        {onAccion && (
          <button
            type="button"
            data-testid={`lote-accion-${lote.lote_id}`}
            onClick={detenerPropagacion(() => onAccion(lote))}
            className="inline-flex items-center justify-center rounded-md bg-[#1A6B3A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#14532D] min-h-[36px]"
          >
            {accionLabel}
          </button>
        )}
      </div>
      <div className={`mt-3 ${compact ? '' : ''}`}>
        <div className="flex items-center justify-between text-[11px] font-semibold text-[#166534]">
          <span>{programadas} / {total} programadas</span>
          <span>{pct}%</span>
        </div>
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#E5E7EB]">
          <div className="h-full rounded-full bg-[#16A34A]" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  )
}
