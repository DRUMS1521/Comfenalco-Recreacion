import { useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import { notify } from '../utils/notify'
import { formatHora } from '../utils/timeFormat'
import AlertBanner from '../components/ui/AlertBanner'
import FieldMessage, { fieldErrorCls } from '../components/ui/FieldMessage'
import ModalOverlay from '../components/ui/ModalOverlay'
import { isFormDirty } from '../components/ui/useModalDismiss'
import { BTN_CANCEL } from '../components/ui/btnCancel'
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

const REGLA_CANCELACION = (
  'Lunes a viernes, 7:00 a. m.–12:00 m. y 2:00 p. m.–5:00 p. m. (America/Bogota), '
  + 'con al menos 1 día hábil de anticipación.'
)

export default function CancelarModal({ solicitud, onClose, onSuccess }) {
  const exigeVentana = solicitud?.estado === 'programado'
  const [motivo, setMotivo] = useState('')
  const [initialForm] = useState({ motivo: '' })
  const isDirty = isFormDirty({ motivo }, initialForm)
  const [loading, setLoading] = useState(false)
  const [tocado, setTocado] = useState(false)
  const [intentoEnvio, setIntentoEnvio] = useState(false)
  const [ventana, setVentana] = useState(null)

  useEffect(() => {
    if (!exigeVentana) {
      setVentana({ permitido: true })
      return
    }
    setVentana(null)
    api.get('/comercial/reprogramacion/ventana', {
      params: { fecha_evento: solicitud.fecha_evento, accion: 'cancelar' },
    })
      .then(({ data }) => setVentana(data))
      .catch(() => setVentana({
        permitido: false,
        mensaje: 'No se pudo validar la ventana laboral.',
        regla: REGLA_CANCELACION,
      }))
  }, [exigeVentana, solicitud.fecha_evento])

  const errorMotivo = useMemo(() => {
    if (!motivo.trim()) return 'El motivo de la cancelación es obligatorio'
    return ''
  }, [motivo])
  const mostrarError = Boolean((tocado || intentoEnvio) && errorMotivo)
  const recreadores = nombresRecreadores(solicitud)
  const bloqueado = exigeVentana && ventana && !ventana.permitido
  const validandoVentana = exigeVentana && !ventana
  const enviarDeshabilitado = loading || Boolean(bloqueado) || validandoVentana

  const submit = async (e) => {
    e.preventDefault()
    if (bloqueado || validandoVentana) return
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
        className="modal-panel bg-white rounded-md border border-ink-200 w-full max-w-lg sm:max-w-[540px] max-h-[90dvh] flex flex-col overflow-hidden overflow-x-hidden"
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

          {exigeVentana && (
            <AlertBanner
              tone={bloqueado ? 'warning' : 'success'}
              title={bloqueado ? 'Fuera de la ventana de cancelación' : 'Dentro de la jornada laboral'}
            >
              <p>
                {validandoVentana
                  ? 'Validando horario de Comfenalco Tolima…'
                  : (ventana?.detalle || ventana?.mensaje || REGLA_CANCELACION)}
              </p>
              <p className="text-[11px] mt-1 opacity-80">
                {ventana?.regla || REGLA_CANCELACION}
              </p>
            </AlertBanner>
          )}

          <div className="rounded-md border border-[#E5E7EB] bg-[#F8FAFC] p-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">Actividad</p>
                <p className="mt-1 text-sm font-medium text-[#111827]">{solicitud.tipo_servicio}</p>
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">Estado actual</p>
                <p className="mt-1 text-sm font-medium text-[#111827]">{etiquetaEstado(solicitud.estado, solicitud.estado_visible)}</p>
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">Fecha</p>
                <p className="mt-1 text-sm font-medium text-[#111827]">{formatFechaLarga(solicitud.fecha_evento)}</p>
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">Horario</p>
                <p className="mt-1 text-sm font-medium text-[#111827]">{formatHora(solicitud.hora_inicio)} – {formatHora(solicitud.hora_fin)}</p>
              </div>
              <div className="sm:col-span-2 min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">Recreadores</p>
                <p className="mt-1 text-sm text-[#111827]">
                  {recreadores.length ? recreadores.join(', ') : 'Sin recreador asignado'}
                </p>
              </div>
            </div>
          </div>

          <div>
            <label className="field-label" htmlFor="motivo-cancelacion">Motivo de la cancelación *</label>
            <textarea
              id="motivo-cancelacion"
              rows={3}
              className={`field-input resize-none ${mostrarError ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`}
              value={motivo}
              disabled={Boolean(bloqueado)}
              onChange={(e) => setMotivo(e.target.value)}
              onBlur={() => setTocado(true)}
              placeholder="Por qué se debe cancelar esta actividad"
            />
            <FieldMessage error={mostrarError ? errorMotivo : ''} />
          </div>

          <div className="flex gap-2 pt-1">
            <button type="button" onClick={requestClose} className={`${BTN_CANCEL} flex-1`}>Cancelar</button>
            <button
              type="submit"
              disabled={enviarDeshabilitado}
              data-testid="cancelar-confirmar"
              className={`${BTN_CANCEL} flex-1`}
            >
              {loading ? 'Enviando…' : 'Solicitar cancelación'}
            </button>
          </div>
        </form>
      </div>
      )}
    </ModalOverlay>
  )
}
