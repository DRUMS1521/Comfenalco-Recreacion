import { useMemo, useState } from 'react'
import api from '../services/api'
import { notify } from '../utils/notify'
import { formatHora } from '../utils/timeFormat'
import AlertBanner from '../components/ui/AlertBanner'
import FieldMessage, { fieldErrorCls } from '../components/ui/FieldMessage'
import ModalOverlay from '../components/ui/ModalOverlay'
import { isFormDirty } from '../components/ui/useModalDismiss'
import { etiquetaEstado } from './constants'
import { formatFechaLarga } from './fechas'

function nombresRecreadores(sol) {
  const lista = sol?.recreadores_asignados || []
  if (lista.length) return lista.map((r) => r.full_name || r.username).filter(Boolean)
  if (sol?.recreador_full_name || sol?.recreador_username) {
    return [sol.recreador_full_name || sol.recreador_username]
  }
  return []
}

export default function CancelarModal({ solicitud, onClose, onSuccess }) {
  const [motivo, setMotivo] = useState('')
  const [initialForm] = useState({ motivo: '' })
  const isDirty = isFormDirty({ motivo }, initialForm)
  const [loading, setLoading] = useState(false)
  const [tocado, setTocado] = useState(false)
  const [intentoEnvio, setIntentoEnvio] = useState(false)

  const errorMotivo = useMemo(() => {
    if (!motivo.trim()) return 'El motivo de la cancelación es obligatorio'
    return ''
  }, [motivo])
  const mostrarError = Boolean((tocado || intentoEnvio) && errorMotivo)
  const recreadores = nombresRecreadores(solicitud)

  const submit = async (e) => {
    e.preventDefault()
    setIntentoEnvio(true)
    if (errorMotivo) {
      notify.error('Revisa el motivo antes de enviar')
      return
    }
    setLoading(true)
    try {
      const { data } = await api.post(`/comercial/solicitudes/${solicitud.id}/cancelar`, {
        motivo: motivo.trim(),
      })
      notify.success('Cancelación enviada a Recreación')
      onSuccess?.(data)
      onClose()
    } catch (err) {
      notify.apiError(err, 'No se pudo solicitar la cancelación')
    } finally {
      setLoading(false)
    }
  }

  return (
    <ModalOverlay
      onClose={onClose}
      isDirty={isDirty}
      isSubmitting={loading}
      className="items-center p-4 sm:p-6"
    >
      {({ requestClose }) => (
      <div
        className="modal-panel bg-white rounded-md border border-ink-200 w-full max-w-xl max-h-[90dvh] flex flex-col overflow-hidden overflow-x-hidden"
        data-testid="cancelar-modal"
      >
        <div className="bg-ink-900 border-b-2 border-accent-500 px-5 py-4 flex items-start justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-white font-bold">Solicitar cancelación</h2>
            <p className="text-ink-300 text-xs mt-0.5">
              {solicitud.empresa} · Recreación debe aprobar o rechazar
            </p>
          </div>
          <button type="button" onClick={requestClose} className="text-ink-300 hover:text-white p-2" aria-label="Cerrar">✕</button>
        </div>
        <form onSubmit={submit} className="modal-panel-body flex-1 min-h-0 min-w-0 max-w-full p-5 space-y-4 overflow-y-auto overflow-x-hidden overscroll-contain" noValidate>
          <AlertBanner tone="warning" title="La actividad no se cancela de inmediato">
            <p>
              La solicitud pasará a <b>Cancelación por aprobar</b>. Recreación decidirá
              si se cancela o si se restaura el estado actual.
            </p>
          </AlertBanner>

          <div className="rounded-md border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 space-y-1">
            <p className="text-xs leading-relaxed text-[#111827]">
              <span className="font-semibold text-[#1A6B3A]">Actividad: </span>
              {solicitud.tipo_servicio} · {formatFechaLarga(solicitud.fecha_evento)} · {formatHora(solicitud.hora_inicio)}–{formatHora(solicitud.hora_fin)}
            </p>
            <p className="text-xs text-[#111827]">
              Estado actual: <b>{etiquetaEstado(solicitud.estado, solicitud.estado_visible)}</b>
            </p>
            <p className="text-xs text-[#111827]">
              Recreadores: {recreadores.length ? recreadores.join(', ') : 'Sin recreador asignado'}
            </p>
          </div>

          <div>
            <label className="field-label" htmlFor="motivo-cancelacion">Motivo de la cancelación *</label>
            <textarea
              id="motivo-cancelacion"
              rows={3}
              className={`field-input resize-none ${mostrarError ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              onBlur={() => setTocado(true)}
              placeholder="Por qué se debe cancelar esta actividad"
            />
            <FieldMessage error={mostrarError ? errorMotivo : ''} />
          </div>

          <div className="flex gap-2 pt-1">
            <button type="button" onClick={requestClose} className="btn-secondary flex-1">Cerrar</button>
            <button type="submit" disabled={loading} className="btn-primary flex-1">
              {loading ? 'Enviando…' : 'Solicitar cancelación'}
            </button>
          </div>
        </form>
      </div>
      )}
    </ModalOverlay>
  )
}
