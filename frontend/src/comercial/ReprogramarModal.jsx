import { useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import { notify } from '../utils/notify'
import AlertBanner from '../components/ui/AlertBanner'
import FieldMessage, { fieldErrorCls } from '../components/ui/FieldMessage'
import TimePicker from '../components/TimePicker'
import HistorialReprogramacion from './HistorialReprogramacion'
import useAuth from '../hooks/useAuth'
import ModalOverlay from '../components/ui/ModalOverlay'
import { isFormDirty } from '../components/ui/useModalDismiss'
import { formatHora } from '../utils/timeFormat'
import {
  MENSAJE_SIN_CAMBIO,
  resumenProgramacionActual,
  validarReprogramacion,
} from './reprogramacionValidacion'

const TIPOS_SERVICIO = [
  'Pausa Activa',
  'Cardio Rumba',
  'Recreación Corporativa',
  'Carrera de Observación',
  'Dance Ball Fit',
  'Rumba Kids',
  'Rumba Dorada',
  'Otro',
]

function esRecreacion(user) {
  return Boolean(user?.is_admin || user?.is_super_admin)
}

function saltaValidacionComercial(user) {
  return Boolean(
    user?.is_admin
    || user?.is_super_admin
    || user?.is_gestor
    || user?.is_jefe_mercadeo
    || user?.cargo === 'Gestor Comercial'
    || user?.cargo === 'Jefe de Mercadeo',
  )
}

export default function ReprogramarModal({ solicitud, onClose, onSuccess }) {
  const { user } = useAuth()
  const recreacion = esRecreacion(user)
  const directoRecreacion = saltaValidacionComercial(user)
  const [form, setForm] = useState({
    fecha_evento: solicitud.fecha_evento || '',
    hora_inicio: solicitud.hora_inicio || '',
    hora_fin: solicitud.hora_fin || '',
    tipo_servicio: solicitud.tipo_servicio || '',
    motivo: '',
  })
  const [initialForm] = useState({
    fecha_evento: solicitud.fecha_evento || '',
    hora_inicio: solicitud.hora_inicio || '',
    hora_fin: solicitud.hora_fin || '',
    tipo_servicio: solicitud.tipo_servicio || '',
    motivo: '',
  })
  const isDirty = isFormDirty(form, initialForm)
  const [ventana, setVentana] = useState(null)
  const [loading, setLoading] = useState(false)
  const [tocado, setTocado] = useState({})
  const [intentoEnvio, setIntentoEnvio] = useState(false)

  useEffect(() => {
    if (recreacion) {
      setVentana({
        permitido: true,
        mensaje: 'Recreación puede reprogramar fuera de la jornada laboral.',
        regla: 'Se valida únicamente que la fecha sea válida y que la hora de fin sea mayor a la de inicio.',
      })
      return
    }
    api.get('/comercial/reprogramacion/ventana', { params: { fecha_evento: solicitud.fecha_evento } })
      .then(({ data }) => setVentana(data))
      .catch(() => setVentana({
        permitido: false,
        mensaje: 'No se pudo validar la ventana laboral.',
        regla: 'Lunes a viernes, 7:00–12:00 y 14:00–17:00 (America/Bogota), con 1 día hábil de anticipación.',
      }))
  }, [solicitud.fecha_evento, recreacion])

  const bloqueado = !recreacion && ventana && !ventana.permitido
  const validacion = useMemo(() => validarReprogramacion(form, solicitud), [form, solicitud])
  const mostrarError = (campo) => Boolean((tocado[campo] || intentoEnvio) && validacion.errors[campo])
  const enviarDeshabilitado = loading || Boolean(bloqueado) || !validacion.valido

  const marcar = (campo) => setTocado((prev) => ({ ...prev, [campo]: true }))

  const actualizar = (campo, valor) => {
    setForm((prev) => ({ ...prev, [campo]: valor }))
    marcar(campo)
  }

  const submit = async (e) => {
    e.preventDefault()
    if (bloqueado) return
    setIntentoEnvio(true)
    if (!validacion.valido) {
      notify.error(validacion.identica ? MENSAJE_SIN_CAMBIO : 'Revisa los campos marcados antes de enviar')
      return
    }
    setLoading(true)
    try {
      const { data } = await api.post(`/comercial/solicitudes/${solicitud.id}/reprogramar`, form)
      if (recreacion) {
        notify.success('Reprogramación lista para reasignar recreadores')
      } else if (directoRecreacion) {
        notify.success('Reprogramación enviada a Recreación')
      } else {
        notify.success('Reprogramación enviada a tu Gestor')
      }
      onSuccess?.(data)
      onClose()
    } catch (err) {
      notify.apiError(err, 'No se pudo reprogramar')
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
      <div className="modal-panel bg-white rounded-md border border-[#E5E7EB] w-full max-w-xl max-h-[90dvh] flex flex-col overflow-hidden overflow-x-hidden" data-testid="reprogramar-modal">
        <div className="bg-[#0F172A] border-b-2 border-[#1A6B3A] px-5 py-4 flex items-start justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-white font-bold">Reprogramar solicitud</h2>
            <p className="text-ink-300 text-xs mt-0.5">
              {solicitud.empresa} · se conserva la empresa y el resto de datos
            </p>
          </div>
          <button onClick={requestClose} className="text-ink-300 hover:text-white p-2">✕</button>
        </div>
        <form onSubmit={submit} className="modal-panel-body flex-1 min-h-0 min-w-0 max-w-full flex flex-col overflow-hidden" noValidate>
        <div className="flex-1 min-h-0 p-5 space-y-4 overflow-y-auto overflow-x-hidden overscroll-contain">
          {recreacion ? (
            <AlertBanner tone="success" title="Sin bloqueo de jornada laboral">
              <p>
                Como Recreación puedes reprogramar en cualquier momento. La solicitud
                pasará a <b>Reprogramación por aprobar</b> para que asignes recreadores enseguida.
              </p>
              <p className="text-[11px] mt-1 opacity-80">
                Solo se exige una fecha válida y que la hora de fin sea mayor a la de inicio.
              </p>
            </AlertBanner>
          ) : (
            <AlertBanner
              tone={bloqueado ? 'warning' : 'success'}
              title={bloqueado ? 'Fuera de la ventana de reprogramación' : 'Dentro de la jornada laboral'}
            >
              <p>{ventana?.detalle || ventana?.mensaje || 'Validando horario de Comfenalco Tolima…'}</p>
              <p className="text-[11px] mt-1 opacity-80">
                {ventana?.regla || 'Lunes a viernes, 7:00 a. m.–12:00 m. y 2:00 p. m.–5:00 p. m. (America/Bogota), con al menos 1 día hábil de anticipación.'}
              </p>
            </AlertBanner>
          )}

          {directoRecreacion && !recreacion && (
            <p className="text-xs text-primary-800 bg-primary-50 border border-primary-200 rounded-md px-3 py-2">
              Esta reprogramación llega directo a Recreación, sin pasar por validación comercial.
            </p>
          )}

          <div className="rounded-md border border-[#E5E7EB] bg-[#F8FAFC] p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">Programación actual</p>
            <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-wide text-slate-500">Fecha</p>
                <p className="text-sm font-medium text-[#111827]">{solicitud.fecha_evento || '—'}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wide text-slate-500">Horario</p>
                <p className="text-sm font-medium text-[#111827]">
                  {formatHora(solicitud.hora_inicio) || '—'}{solicitud.hora_fin ? ` – ${formatHora(solicitud.hora_fin)}` : ''}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[11px] uppercase tracking-wide text-slate-500">Actividad</p>
                <p className="text-sm font-medium text-[#111827]">{solicitud.tipo_servicio || resumenProgramacionActual(solicitud)}</p>
              </div>
            </div>
          </div>

          <div className="grid min-w-0 max-w-full grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0 max-w-full">
              <label className="field-label">Nueva fecha *</label>
              <input
                type="date"
                className={fieldErrorCls(mostrarError('fecha_evento'))}
                value={form.fecha_evento}
                disabled={bloqueado}
                onChange={(e) => actualizar('fecha_evento', e.target.value)}
                onBlur={() => marcar('fecha_evento')}
              />
              <FieldMessage error={mostrarError('fecha_evento') ? validacion.errors.fecha_evento : ''} />
            </div>
            <div className="min-w-0 max-w-full">
              <label className="field-label">Nueva actividad *</label>
              <select
                className={fieldErrorCls(mostrarError('tipo_servicio'))}
                value={form.tipo_servicio}
                disabled={bloqueado}
                onChange={(e) => actualizar('tipo_servicio', e.target.value)}
                onBlur={() => marcar('tipo_servicio')}
              >
                <option value="">Selecciona la actividad</option>
                {TIPOS_SERVICIO.map((t) => <option key={t} value={t}>{t}</option>)}
                {form.tipo_servicio && !TIPOS_SERVICIO.includes(form.tipo_servicio) && (
                  <option value={form.tipo_servicio}>{form.tipo_servicio}</option>
                )}
              </select>
              <FieldMessage error={mostrarError('tipo_servicio') ? validacion.errors.tipo_servicio : ''} />
            </div>
            <div>
              <label className="field-label">Nueva hora de inicio *</label>
              <TimePicker
                value={form.hora_inicio}
                hasError={mostrarError('hora_inicio')}
                disabled={!!bloqueado}
                onChange={(v) => { if (!bloqueado) actualizar('hora_inicio', v) }}
              />
              <FieldMessage error={mostrarError('hora_inicio') ? validacion.errors.hora_inicio : ''} />
            </div>
            <div>
              <label className="field-label">Nueva hora de fin *</label>
              <TimePicker
                value={form.hora_fin}
                hasError={mostrarError('hora_fin')}
                disabled={!!bloqueado}
                onChange={(v) => { if (!bloqueado) actualizar('hora_fin', v) }}
              />
              <FieldMessage error={mostrarError('hora_fin') ? validacion.errors.hora_fin : ''} />
            </div>
          </div>

          <div>
            <label className="field-label">Motivo del cambio *</label>
            <textarea
              rows={3}
              className={`field-input resize-none ${mostrarError('motivo') ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`}
              disabled={bloqueado}
              value={form.motivo}
              onChange={(e) => actualizar('motivo', e.target.value)}
              onBlur={() => marcar('motivo')}
              placeholder="Por qué se mueve la fecha, el horario o la actividad"
            />
            <FieldMessage error={mostrarError('motivo') ? validacion.errors.motivo : ''} />
          </div>

          {validacion.identica && (
            <p
              role="status"
              className="text-sm text-[#111827] bg-[#F8FAFC] border border-[#E5E7EB] rounded-md px-3 py-2"
            >
              {MENSAJE_SIN_CAMBIO}
            </p>
          )}

          <HistorialReprogramacion items={solicitud.reprogramaciones} compact />
        </div>

          <div className="shrink-0 bg-[#F8FAFC] border-t border-[#E5E7EB] px-5 py-3">
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <button type="button" onClick={requestClose} className="btn-secondary">Cerrar</button>
              <button type="submit" disabled={enviarDeshabilitado} className="btn-primary">
                {loading ? 'Enviando…' : recreacion ? 'Guardar y reasignar' : 'Enviar reprogramación'}
              </button>
            </div>
          </div>
        </form>
      </div>
      )}
    </ModalOverlay>
  )
}
