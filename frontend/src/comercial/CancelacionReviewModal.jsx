import { useState } from 'react'
import { formatHora } from '../utils/timeFormat'
import { etiquetaEstado } from './constants'
import { formatFechaLarga, formatPedidoEn } from './fechas'
import ModalOverlay from '../components/ui/ModalOverlay'
import FieldMessage from '../components/ui/FieldMessage'

function nombresRecreadores(sol) {
  const lista = sol?.recreadores_asignados || []
  if (lista.length) return lista.map((r) => r.full_name || r.username).filter(Boolean)
  if (sol?.recreador_full_name || sol?.recreador_username) {
    return [sol.recreador_full_name || sol.recreador_username]
  }
  return []
}

export default function CancelacionReviewModal({
  solicitud: s,
  onClose,
  onVerDetalle,
  onAprobar,
  onRechazar,
}) {
  const [rechazando, setRechazando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const pedidoPor = s.cancelacion_solicitada_por_nombre || s.promotor_nombre
  const cuando = formatPedidoEn(s.fecha_solicitud_cancelacion)
  const recreadores = nombresRecreadores(s)
  const previo = etiquetaEstado(s.estado_previo_cancelacion)

  const confirmarRechazo = async () => {
    const texto = motivo.trim()
    if (!texto) {
      setError('El motivo del rechazo es obligatorio')
      return
    }
    setLoading(true)
    try {
      await onRechazar(s, texto)
    } finally {
      setLoading(false)
    }
  }

  return (
    <ModalOverlay onClose={onClose} isDirty={Boolean(motivo.trim())} isSubmitting={loading} className="items-center p-4 sm:p-6">
      {({ requestClose }) => (
      <div
        className="modal-panel bg-white rounded-md w-full max-w-3xl max-h-[90dvh] flex flex-col overflow-hidden shadow-xl"
        data-testid="cancelacion-review-modal"
      >
        <div className="bg-[#111827] px-5 py-4 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[#C2410C] text-white">
              Cancelación por aprobar
            </span>
            <h2 className="text-white font-bold text-lg mt-2 truncate">{s.empresa}</h2>
            {(pedidoPor || cuando) && (
              <p className="text-slate-300 text-xs mt-0.5">
                Pedido por {pedidoPor || 'comercial'}
                {cuando ? ` · ${cuando}` : ''}
              </p>
            )}
          </div>
          <button type="button" onClick={requestClose} className="text-slate-300 hover:text-white p-2" aria-label="Cerrar">
            ✕
          </button>
        </div>

        <div className="flex-1 min-h-0 p-5 space-y-4 overflow-y-auto overflow-x-hidden overscroll-contain bg-white">
          {s.motivo_cancelacion && (
            <div className="flex items-start gap-2 rounded-md bg-[#FFF7ED] border border-[#FED7AA] text-[#9A3412] px-3 py-2.5">
              <p className="text-sm">{s.motivo_cancelacion}</p>
            </div>
          )}

          <div className="rounded-md border border-[#E5E7EB] bg-[#F8FAFC] p-3 space-y-2 text-sm text-[#111827]">
            <p><span className="font-semibold text-[#1A6B3A]">Actividad: </span>{s.tipo_servicio}</p>
            <p><span className="font-semibold text-[#1A6B3A]">Fecha: </span>{formatFechaLarga(s.fecha_evento)}</p>
            <p><span className="font-semibold text-[#1A6B3A]">Horario: </span>{formatHora(s.hora_inicio)} – {formatHora(s.hora_fin)}</p>
            <p><span className="font-semibold text-[#1A6B3A]">Estado previo: </span>{previo || '—'}</p>
            <p><span className="font-semibold text-[#1A6B3A]">Recreadores: </span>{recreadores.length ? recreadores.join(', ') : 'Sin recreador asignado'}</p>
          </div>

          {rechazando && (
            <div>
              <label className="field-label" htmlFor="motivo-rechazo-cancelacion">Motivo del rechazo *</label>
              <textarea
                id="motivo-rechazo-cancelacion"
                rows={3}
                className={`field-input resize-none ${error ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`}
                value={motivo}
                onChange={(e) => { setMotivo(e.target.value); if (error) setError('') }}
                placeholder="Explica por qué no se cancela la actividad"
              />
              <FieldMessage error={error} />
            </div>
          )}
        </div>

        <div className="bg-slate-50 border-t border-slate-200 px-5 py-4 space-y-3">
          <div className="flex flex-wrap gap-2 sm:justify-end">
            <button type="button" className="btn-secondary btn-sm" onClick={() => onVerDetalle(s)}>
              Ver detalle
            </button>
            {!rechazando ? (
              <>
                <button
                  type="button"
                  className="btn-sm inline-flex items-center justify-center px-3 py-2 rounded-md border border-red-200 text-red-700 bg-white hover:bg-red-50 text-[11px] font-semibold"
                  onClick={() => setRechazando(true)}
                >
                  Rechazar cancelación
                </button>
                <button
                  type="button"
                  className="btn-sm inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-[#1a6b3a] text-white hover:bg-[#165830] text-[11px] font-semibold uppercase tracking-wider"
                  onClick={() => onAprobar(s)}
                >
                  Aprobar cancelación
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn-secondary btn-sm" onClick={() => { setRechazando(false); setError('') }}>
                  Volver
                </button>
                <button
                  type="button"
                  disabled={loading}
                  className="btn-sm inline-flex items-center justify-center px-3 py-2 rounded-md bg-[#B91C1C] text-white hover:bg-[#991B1B] text-[11px] font-semibold"
                  onClick={confirmarRechazo}
                >
                  {loading ? 'Rechazando…' : 'Confirmar rechazo'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
      )}
    </ModalOverlay>
  )
}
