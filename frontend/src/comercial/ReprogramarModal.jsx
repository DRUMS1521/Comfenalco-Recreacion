import { useEffect, useState } from 'react'
import api from '../services/api'
import { notify } from '../utils/notify'
import TimePicker from '../components/TimePicker'
import HistorialReprogramacion from './HistorialReprogramacion'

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

export default function ReprogramarModal({ solicitud, onClose, onSuccess }) {
  const [form, setForm] = useState({
    fecha_evento: solicitud.fecha_evento || '',
    hora_inicio: solicitud.hora_inicio || '',
    hora_fin: solicitud.hora_fin || '',
    tipo_servicio: solicitud.tipo_servicio || '',
    motivo: '',
  })
  const [ventana, setVentana] = useState(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    api.get('/comercial/reprogramacion/ventana', { params: { fecha_evento: solicitud.fecha_evento } })
      .then(({ data }) => setVentana(data))
      .catch(() => setVentana({
        permitido: false,
        mensaje: 'No se pudo validar la ventana laboral.',
        regla: 'Lunes a viernes, 7:00–12:00 y 14:00–17:00 (America/Bogota), con 1 día hábil de anticipación.',
      }))
  }, [solicitud.fecha_evento])

  const bloqueado = ventana && !ventana.permitido

  const submit = async (e) => {
    e.preventDefault()
    if (bloqueado) return
    if (!form.motivo.trim()) {
      notify.error('El motivo del cambio es obligatorio')
      return
    }
    if (form.hora_fin <= form.hora_inicio) {
      notify.error('La hora de fin debe ser mayor a la de inicio')
      return
    }
    setLoading(true)
    try {
      await api.post(`/comercial/solicitudes/${solicitud.id}/reprogramar`, form)
      notify.success('Reprogramación enviada a tu Gestor')
      onSuccess?.()
      onClose()
    } catch (err) {
      notify.error(err.response?.data?.detail || 'No se pudo reprogramar')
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
        <form onSubmit={submit} className="p-5 space-y-4 overflow-y-auto">
          <div className={`rounded-md border px-3 py-2 text-sm ${bloqueado ? 'border-orange-300 bg-orange-50 text-orange-900' : 'border-primary-200 bg-primary-50 text-primary-900'}`}>
            <p className="font-semibold">{bloqueado ? 'Fuera de la ventana de reprogramación' : 'Dentro de la jornada laboral'}</p>
            <p className="text-xs mt-1">
              {ventana?.detalle || ventana?.mensaje || 'Validando horario de Comfenalco Tolima…'}
            </p>
            <p className="text-[11px] mt-1 opacity-80">
              {ventana?.regla || 'Lunes a viernes, 7:00 a. m.–12:00 m. y 2:00 p. m.–5:00 p. m. (America/Bogota), con al menos 1 día hábil de anticipación.'}
            </p>
          </div>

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
                disabled={!!bloqueado}
                onChange={(v) => { if (!bloqueado) setForm((p) => ({ ...p, hora_inicio: v })) }}
              />
            </div>
            <div>
              <label className="field-label">Nueva hora de fin *</label>
              <TimePicker
                value={form.hora_fin}
                disabled={!!bloqueado}
                onChange={(v) => { if (!bloqueado) setForm((p) => ({ ...p, hora_fin: v })) }}
              />
            </div>
          </div>

          <div>
            <label className="field-label">Motivo del cambio *</label>
            <textarea
              rows={3}
              className="field-input resize-none"
              disabled={bloqueado}
              value={form.motivo}
              onChange={(e) => setForm((p) => ({ ...p, motivo: e.target.value }))}
              placeholder="Por qué se mueve la fecha, el horario o la actividad"
            />
          </div>

          <HistorialReprogramacion items={solicitud.reprogramaciones} compact />

          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">Cerrar</button>
            <button type="submit" disabled={loading || bloqueado} className="btn-primary flex-1">
              {loading ? 'Enviando…' : 'Enviar reprogramación'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
