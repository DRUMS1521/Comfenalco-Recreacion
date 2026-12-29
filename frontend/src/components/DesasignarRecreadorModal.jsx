import { useMemo, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import api from '../services/api'
import { notify } from '../utils/notify'
import { formatHora } from '../utils/timeFormat'
import { formatFechaLarga } from '../comercial/fechas'
import { nombreVisibleSolicitud } from '../utils/tipoCliente'
import {
  MOTIVOS_DESASIGNACION,
  conteoAsignados,
} from '../utils/alertaRecreador'
import ModalOverlay from './ui/ModalOverlay'
import { BTN_CANCEL } from './ui/btnCancel'
import FieldMessage from './ui/FieldMessage'

export default function DesasignarRecreadorModal({
  solicitud,
  recreador,
  onClose,
  onSuccess,
}) {
  const [motivo, setMotivo] = useState('')
  const [detalle, setDetalle] = useState('')
  const [intento, setIntento] = useState(false)
  const [loading, setLoading] = useState(false)

  const asignados = conteoAsignados(solicitud)
  const quedan = Math.max(0, asignados - 1)
  const esUltimo = quedan === 0
  const necesarios = Number(solicitud?.cantidad_recreadores || 0)
  const faltaran = Math.max(0, necesarios - quedan)
  const nombreRec = recreador?.full_name || recreador?.username || 'este recreador'

  const errorMotivo = !motivo ? 'El motivo es obligatorio' : ''
  const errorDetalle = motivo === 'Otro' && !detalle.trim()
    ? 'El detalle es obligatorio cuando el motivo es Otro'
    : ''
  const mostrarErrores = intento && (errorMotivo || errorDetalle)

  const avisoRestantes = useMemo(() => {
    if (esUltimo) return ''
    if (faltaran > 0) {
      return `Quedarán ${quedan} recreador${quedan !== 1 ? 'es' : ''} asignado${quedan !== 1 ? 's' : ''}. El evento seguirá programado, pero incompleto respecto a los ${necesarios} solicitados.`
    }
    return `Quedarán ${quedan} recreador${quedan !== 1 ? 'es' : ''} asignado${quedan !== 1 ? 's' : ''}.`
  }, [esUltimo, faltaran, quedan, necesarios])

  const confirmar = async (e) => {
    e.preventDefault()
    setIntento(true)
    if (errorMotivo || errorDetalle) {
      notify.error('Revisa el motivo antes de confirmar')
      return
    }
    setLoading(true)
    try {
      const { data } = await api.post(`/solicitudes/${solicitud.id}/desasignar-recreador`, {
        recreador_id: recreador.id,
        motivo,
        detalle_motivo: detalle.trim() || null,
      })
      notify.success(
        data?.alerta_sin_recreador
          ? 'Recreador desasignado. El evento quedó en alerta urgente.'
          : 'Recreador desasignado',
      )
      onSuccess?.(data)
      onClose?.()
    } catch (err) {
      notify.apiError(err, 'No se pudo desasignar al recreador')
    } finally {
      setLoading(false)
    }
  }

  return (
    <ModalOverlay onClose={onClose} stacked>
      {({ requestClose }) => (
        <div
          className="w-full max-w-lg overflow-hidden rounded-md border-2 border-[#0F172A] bg-white shadow-2xl"
          data-testid="modal-desasignar-recreador"
          role="dialog"
          aria-labelledby="titulo-desasignar-recreador"
        >
          <div className="border-b-2 border-[#DC2626] bg-[#0F172A] px-5 py-4">
            <h2 id="titulo-desasignar-recreador" className="text-base font-extrabold text-white">
              Confirmar desasignación
            </h2>
            <p className="mt-1 text-xs text-slate-200">
              Esta acción libera de inmediato el horario del recreador.
            </p>
          </div>

          <form onSubmit={confirmar} className="space-y-4 p-5">
            <div className="rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2.5">
              <p className="text-sm font-bold text-[#0F172A]">{nombreVisibleSolicitud(solicitud)}</p>
              <p className="mt-0.5 text-xs text-[#334155]">
                {solicitud?.tipo_servicio} · {formatFechaLarga(solicitud?.fecha_evento)} · {formatHora(solicitud?.hora_inicio)}
                {solicitud?.hora_fin ? ` – ${formatHora(solicitud.hora_fin)}` : ''}
              </p>
              <p className="mt-2 text-sm text-[#0F172A]">
                Recreador a desasignar: <span className="font-extrabold">{nombreRec}</span>
              </p>
            </div>

            {esUltimo ? (
              <div
                data-testid="aviso-ultimo-recreador"
                className="rounded-md border-2 border-[#DC2626] bg-[#FEF2F2] px-3 py-3"
              >
                <p className="flex items-center gap-1.5 text-sm font-extrabold text-[#991B1B]">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  El evento quedará sin recreador
                </p>
                <p className="mt-1 text-sm font-medium text-[#7F1D1D]">
                  Volverá a “Por programar” con Alerta urgente. Recreación deberá asignar un reemplazo.
                </p>
              </div>
            ) : (
              <div
                data-testid="aviso-quedan-recreadores"
                className="rounded-md border border-[#F59E0B] bg-[#FFFBEB] px-3 py-2.5"
              >
                <p className="text-sm font-semibold text-[#92400E]">{avisoRestantes}</p>
              </div>
            )}

            <label className="block">
              <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-[#0F172A]">
                Motivo obligatorio
              </span>
              <select
                data-testid="select-motivo-desasignacion"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                className="field-input w-full border-[#0F172A] bg-white py-2 text-sm text-[#0F172A]"
              >
                <option value="">Selecciona un motivo</option>
                {MOTIVOS_DESASIGNACION.map((opcion) => (
                  <option key={opcion} value={opcion}>{opcion}</option>
                ))}
              </select>
              {mostrarErrores && errorMotivo ? <FieldMessage error={errorMotivo} /> : null}
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-[#0F172A]">
                Nota / detalle {motivo === 'Otro' ? '(obligatorio)' : '(opcional)'}
              </span>
              <textarea
                data-testid="detalle-motivo-desasignacion"
                value={detalle}
                onChange={(e) => setDetalle(e.target.value)}
                rows={3}
                className="field-input w-full border-[#0F172A] bg-white py-2 text-sm text-[#0F172A]"
                placeholder="Agrega contexto para el historial y las notificaciones"
              />
              {mostrarErrores && errorDetalle ? <FieldMessage error={errorDetalle} /> : null}
            </label>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={requestClose}
                className={BTN_CANCEL}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={loading}
                data-testid="btn-confirmar-desasignacion"
                className="inline-flex items-center justify-center rounded-md border border-[#0F172A] bg-[#0F172A] px-4 py-2.5 text-sm font-extrabold text-white hover:bg-[#1E293B] disabled:opacity-50"
              >
                {loading ? 'Desasignando…' : 'Confirmar desasignación'}
              </button>
            </div>
          </form>
        </div>
      )}
    </ModalOverlay>
  )
}
