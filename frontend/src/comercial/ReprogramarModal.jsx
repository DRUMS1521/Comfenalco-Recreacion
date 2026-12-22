import { useEffect, useState } from 'react'
import api from '../services/api'
import { notify } from '../utils/notify'
import AlertBanner from '../components/ui/AlertBanner'
import FieldMessage from '../components/ui/FieldMessage'
import TimePicker from '../components/TimePicker'
import HistorialReprogramacion from './HistorialReprogramacion'
import useAuth from '../hooks/useAuth'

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
  const [ventana, setVentana] = useState(null)
  const [loading, setLoading] = useState(false)
  const [errors, setErrors] = useState({})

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

  const submit = async (e) => {
    e.preventDefault()
    if (bloqueado) return
    const next = {}
    if (!form.motivo.trim()) next.motivo = 'Escribe el motivo del cambio'
    if (!form.fecha_evento) next.fecha_evento = 'Indica la nueva fecha'
    if (!form.hora_inicio) next.hora_inicio = 'Indica la nueva hora de inicio'
    if (!form.hora_fin) next.hora_fin = 'Indica la nueva hora de fin'
    if (form.hora_inicio && form.hora_fin && form.hora_fin <= form.hora_inicio) {
      next.hora_fin = 'La hora de fin debe ser mayor a la de inicio'
    }
    if (Object.keys(next).length) {
      setErrors(next)
      notify.error('Revisa los campos marcados antes de enviar')
      return
    }
    setErrors({})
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
    <div className="modal-overlay items-end sm:items-center p-0 sm:p-4">
      <div className="bg-white rounded-t-md sm:rounded-md border border-ink-200 w-full sm:max-w-xl max-h-[95vh] flex flex-col">
        <div className="bg-ink-900 border-b-2 border-accent-500 px-5 py-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-white font-bold">Reprogramar solicitud</h2>
            <p className="text-ink-300 text-xs mt-0.5">
              {solicitud.empresa} · se conserva la empresa y el resto de datos
            </p>
          </div>
          <button onClick={onClose} className="text-ink-300 hover:text-white p-2">✕</button>
        </div>
        <form onSubmit={submit} className="p-5 space-y-4 overflow-y-auto" noValidate>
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="field-label">Nueva fecha *</label>
              <input
                type="date"
                className="field-input"
                value={form.fecha_evento}
                disabled={bloqueado}
                onChange={(e) => setForm((p) => ({ ...p, fecha_evento: e.target.value }))}
              />
              <FieldMessage error={errors.fecha_evento} />
            </div>
            <div>
              <label className="field-label">Nueva actividad *</label>
              <select
                className="field-input"
                value={form.tipo_servicio}
                disabled={bloqueado}
                onChange={(e) => setForm((p) => ({ ...p, tipo_servicio: e.target.value }))}
              >
                {TIPOS_SERVICIO.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="field-label">Nueva hora de inicio *</label>
              <TimePicker
                value={form.hora_inicio}
                hasError={!!errors.hora_inicio}
                disabled={!!bloqueado}
                onChange={(v) => { if (!bloqueado) { setForm((p) => ({ ...p, hora_inicio: v })); setErrors((e) => ({ ...e, hora_inicio: '' })) } }}
              />
              <FieldMessage error={errors.hora_inicio} />
            </div>
            <div>
              <label className="field-label">Nueva hora de fin *</label>
              <TimePicker
                value={form.hora_fin}
                hasError={!!errors.hora_fin}
                disabled={!!bloqueado}
                onChange={(v) => { if (!bloqueado) { setForm((p) => ({ ...p, hora_fin: v })); setErrors((e) => ({ ...e, hora_fin: '' })) } }}
              />
              <FieldMessage error={errors.hora_fin} />
            </div>
          </div>

          <div>
            <label className="field-label">Motivo del cambio *</label>
            <textarea
              rows={3}
              className={`field-input resize-none ${errors.motivo ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`}
              disabled={bloqueado}
              value={form.motivo}
              onChange={(e) => { setForm((p) => ({ ...p, motivo: e.target.value })); if (errors.motivo) setErrors((er) => ({ ...er, motivo: '' })) }}
              placeholder="Por qué se mueve la fecha, el horario o la actividad"
            />
            <FieldMessage error={errors.motivo} />
          </div>

          <HistorialReprogramacion items={solicitud.reprogramaciones} compact />

          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">Cerrar</button>
            <button type="submit" disabled={loading || bloqueado} className="btn-primary flex-1">
              {loading ? 'Enviando…' : recreacion ? 'Guardar y reasignar' : 'Enviar reprogramación'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
