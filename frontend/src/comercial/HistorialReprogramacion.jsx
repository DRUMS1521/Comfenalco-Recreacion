import { formatHora } from '../utils/timeFormat'

function parseJson(valor) {
  if (!valor) return null
  if (typeof valor === 'object') return valor
  try {
    return JSON.parse(valor)
  } catch {
    return null
  }
}

function Bloque({ titulo, fecha, inicio, fin, tipo, extra }) {
  return (
    <div className="flex-1 min-w-0 bg-white border border-ink-100 rounded-md p-3">
      <p className="text-[10px] uppercase tracking-wider font-semibold text-ink-400 mb-1">{titulo}</p>
      <p className="text-sm font-semibold text-ink-800">{fecha || '—'}</p>
      <p className="text-xs text-ink-500">{formatHora(inicio)}{fin ? ` – ${formatHora(fin)}` : ''}</p>
      <p className="text-xs text-ink-600 mt-0.5">{tipo}</p>
      {extra && <p className="text-[11px] text-ink-400 mt-1">{extra}</p>}
    </div>
  )
}

export default function HistorialReprogramacion({ items, compact = false }) {
  const lista = items || []
  if (!lista.length) return null
  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-500">
        Historial de cambios · Antes → Ahora
      </p>
      {lista.map((h) => {
        const recs = parseJson(h.recreadores_anteriores) || []
        const nombres = recs.map((r) => r.nombre || r.username || `#${r.id}`).filter(Boolean).join(', ')
        return (
          <div key={h.id} className="border border-accent-500/40 bg-[#fbf7ee] rounded-md p-3">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-accent-800">
                Versión {h.version} · cambio
              </span>
              {h.created_at && (
                <span className="text-[10px] text-ink-400">
                  {new Date(h.created_at).toLocaleString('es-CO')}
                </span>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-2 items-stretch">
              <Bloque
                titulo="Antes"
                fecha={h.fecha_evento_anterior}
                inicio={h.hora_inicio_anterior}
                fin={h.hora_fin_anterior}
                tipo={h.tipo_servicio_anterior}
                extra={nombres ? `Recreador(es): ${nombres}` : 'Sin recreador asignado'}
              />
              <div className="hidden sm:flex items-center text-accent-700 font-bold px-1">→</div>
              <Bloque
                titulo="Ahora"
                fecha={h.fecha_evento_nueva}
                inicio={h.hora_inicio_nueva}
                fin={h.hora_fin_nueva}
                tipo={h.tipo_servicio_nueva}
              />
            </div>
            {h.motivo && <p className="text-xs text-ink-600 mt-2">Motivo: {h.motivo}</p>}
            {h.solicitado_por_nombre && (
              <p className="text-[11px] text-ink-400 mt-0.5">Pedido por {h.solicitado_por_nombre}</p>
            )}
            {h.motivo_rechazo && (
              <p className="text-xs text-ink-800 mt-1">Rechazo: {h.motivo_rechazo}</p>
            )}
          </div>
        )
      })}
    </div>
  )
}
