import { useState } from 'react'
import { formatHora } from '../utils/timeFormat'
import { etiquetaEstado } from './constants'
import { EstadoBadge } from './ui'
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

function Dato({ label, children }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">{label}</p>
      <div className="mt-1 text-sm font-medium text-[#111827] break-words">{children}</div>
    </div>
  )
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
  const previo = s.estado_previo_cancelacion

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
        className="modal-panel bg-white rounded-md w-full max-w-lg sm:max-w-[540px] max-h-[90dvh] flex flex-col overflow-hidden shadow-xl"
        data-testid="cancelacion-review-modal"
      >
        <div className="bg-[#111827] px-5 py-4 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[#BE123C] text-white">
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

        <div className="flex-1 min-h-0 px-5 py-4 space-y-3 overflow-y-auto overflow-x-hidden overscroll-contain bg-white">
          {s.motivo_cancelacion && (
            <div className="rounded-md border border-[#FECDD3] border-l-4 border-l-[#E11D48] bg-[#FFF5F5] px-3 py-2.5 dark:bg-[#3F1219] dark:border-[#9F1239]/45 dark:border-l-[#E11D48]">
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#881337] dark:text-[#FECDD3]">
                <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M12 18a9 9 0 110-18 9 9 0 010 18z" />
                </svg>
                Motivo de la cancelación
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-[#9F1239] dark:text-[#FDA4AF]">{s.motivo_cancelacion}</p>
            </div>
          )}

          <div className="rounded-md border border-[#E5E7EB] bg-[#F8FAFC] p-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Dato label="Actividad">{s.tipo_servicio || '—'}</Dato>
              <Dato label="Estado previo">
                {previo ? <EstadoBadge estado={previo} /> : '—'}
              </Dato>
              <Dato label="Fecha">{formatFechaLarga(s.fecha_evento)}</Dato>
              <Dato label="Horario">{formatHora(s.hora_inicio)} – {formatHora(s.hora_fin)}</Dato>
              <div className="sm:col-span-2 min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">Recreadores asignados</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {recreadores.length ? recreadores.map((nombre) => (
                    <span
                      key={nombre}
                      className="inline-flex items-center rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#166534]"
                    >
                      {nombre}
                    </span>
                  )) : (
                    <span className="text-sm text-[#64748B]">Sin recreador asignado</span>
                  )}
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-[#64748B]">
                  Al aprobar, la actividad pasa a Cancelada y se libera la agenda asignada.
                </p>
              </div>
            </div>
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
              <p className="mt-1 text-[11px] text-[#64748B]">
                Al rechazar, la solicitud vuelve a {etiquetaEstado(previo) || 'su estado anterior'} con recreadores, fecha y horario intactos.
              </p>
            </div>
          )}
        </div>

        <div className="bg-[#F8FAFC] border-t border-[#E5E7EB] px-5 py-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              className="text-sm font-semibold text-[#1A6B3A] hover:underline text-left"
              onClick={() => onVerDetalle(s)}
            >
              Ver detalle
            </button>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              {!rechazando ? (
                <>
                  <button
                    type="button"
                    className="inline-flex items-center justify-center px-3 py-2 rounded-md border border-red-200 text-red-700 bg-white hover:bg-red-50 text-[11px] font-semibold"
                    onClick={() => setRechazando(true)}
                  >
                    Rechazar cancelación
                  </button>
                  <button
                    type="button"
                    className="inline-flex items-center justify-center px-3 py-2 rounded-md bg-[#1A6B3A] text-white hover:bg-[#14532D] text-[11px] font-semibold uppercase tracking-wider"
                    onClick={() => onAprobar(s)}
                  >
                    Aprobar cancelación
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => { setRechazando(false); setError(''); setMotivo('') }}
                  >
                    Volver
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    className="inline-flex items-center justify-center px-3 py-2 rounded-md bg-[#B91C1C] text-white hover:bg-[#991B1B] text-[11px] font-semibold"
                    onClick={confirmarRechazo}
                  >
                    {loading ? 'Rechazando…' : 'Confirmar rechazo'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
      )}
    </ModalOverlay>
  )
}
