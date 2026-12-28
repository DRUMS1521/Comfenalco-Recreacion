import { useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import { notify } from '../utils/notify'
import { getErrorMessage } from '../utils/apiError'
import { formatHora } from '../utils/timeFormat'
import { formatFechaLarga } from '../comercial/fechas'
import ModalOverlay from './ui/ModalOverlay'
import { BTN_CANCEL } from './ui/btnCancel'
import TimePicker from './TimePicker'
import { agruparFechasPorMes, etiquetaMes } from '../utils/recurrenciaMasiva'

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

function diaSemana(fecha) {
  const d = new Date(`${fecha}T00:00:00`)
  return DIAS[d.getDay()]
}

export default function ProgramarLoteModal({ loteId, onClose, onSuccess }) {
  const [lote, setLote] = useState(null)
  const [recreadores, setRecreadores] = useState([])
  const [asignacion, setAsignacion] = useState({})
  const [horas, setHoras] = useState({})
  const [errorFecha, setErrorFecha] = useState({})
  const [okFecha, setOkFecha] = useState({})
  const [cargando, setCargando] = useState(true)
  const [accion, setAccion] = useState(null)
  const [motivo, setMotivo] = useState('')
  const [paso, setPaso] = useState(1)
  const [enviando, setEnviando] = useState(false)
  const [verProgramadas, setVerProgramadas] = useState(true)

  const cargar = async () => {
    setCargando(true)
    try {
      const [{ data }, rec] = await Promise.all([
        api.get(`/lotes/${loteId}`),
        api.get('/auth/recreadores'),
      ])
      setLote(data)
      setRecreadores(rec.data || [])
    } catch (e) {
      notify.apiError(e, 'No se pudo cargar el lote')
    } finally {
      setCargando(false)
    }
  }

  useEffect(() => { cargar() }, [loteId])

  const pendientes = useMemo(
    () => (lote?.fechas || []).filter((f) => f.estado === 'pendiente'),
    [lote],
  )
  const programadas = useMemo(
    () => (lote?.fechas || []).filter((f) => f.estado === 'programado' || f.estado === 'finalizado'),
    [lote],
  )
  const grupos = agruparFechasPorMes(pendientes)
  const total = lote?.total_fechas || 0
  const hechas = lote?.programadas || 0

  const toggleRecreador = (solicitudId, recreadorId) => {
    setAsignacion((prev) => {
      const actual = prev[solicitudId] || []
      const next = actual.includes(recreadorId)
        ? actual.filter((id) => id !== recreadorId)
        : [...actual, recreadorId]
      return { ...prev, [solicitudId]: next }
    })
  }

  const programar = async (fecha) => {
    const ids = asignacion[fecha.id] || []
    if (!ids.length) {
      setErrorFecha((prev) => ({ ...prev, [fecha.id]: 'Selecciona al menos un recreador' }))
      return
    }
    setErrorFecha((prev) => ({ ...prev, [fecha.id]: '' }))
    try {
      const hora = horas[fecha.id] || {}
      await api.post(`/lotes/${loteId}/programar-fecha/${fecha.id}`, {
        recreador_ids: ids,
        hora_inicio: hora.hora_inicio || fecha.hora_inicio,
        hora_fin: hora.hora_fin || fecha.hora_fin,
      })
      setOkFecha((prev) => ({ ...prev, [fecha.id]: true }))
      notify.success('Fecha programada')
      await cargar()
      onSuccess?.()
    } catch (e) {
      const detalle = getErrorMessage(e, 'No se pudo programar la fecha')
      setErrorFecha((prev) => ({ ...prev, [fecha.id]: detalle }))
    }
  }

  const confirmarAccion = async () => {
    if (accion === 'devolver' && !motivo.trim()) {
      notify.error('El motivo es obligatorio')
      return
    }
    setEnviando(true)
    try {
      if (accion === 'devolver') {
        await api.post(`/lotes/${loteId}/devolver`, { motivo: motivo.trim() })
        notify.success('Pendientes devueltas a Por corregir')
      } else {
        await api.post(`/lotes/${loteId}/cancelar`, { motivo: motivo.trim() || 'Cancelación de fechas pendientes del lote' })
        notify.success('Pendientes del lote canceladas')
      }
      onSuccess?.()
      onClose()
    } catch (e) {
      notify.apiError(e, 'No se pudo completar la acción')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <ModalOverlay onClose={onClose} isSubmitting={enviando} labelledBy="programar-lote-titulo">
      {({ requestClose }) => (
        <div className="modal-panel bg-white border border-[#E5E7EB] w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden rounded-md" data-testid="programar-lote-modal">
          <div className="bg-[#0F172A] border-b-2 border-[#1A6B3A] px-4 sm:px-5 py-4 flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#86EFAC]">Programar fechas</p>
              <h2 id="programar-lote-titulo" className="text-white font-bold text-base sm:text-lg mt-1">
                {lote?.empresa || 'Lote masivo'} · {lote?.codigo}
              </h2>
              <p className="text-slate-300 text-xs mt-0.5">
                {lote?.tipo_servicio} · {lote?.municipio} · {formatHora(lote?.hora_inicio_base)} – {formatHora(lote?.hora_fin_base)}
              </p>
            </div>
            <button type="button" onClick={requestClose} className="text-slate-300 hover:text-white p-1">Cerrar</button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-4 space-y-3 bg-[#F8FAFC]">
            {cargando || !lote ? (
              <p className="text-sm text-[#64748B]">Cargando lote…</p>
            ) : (
              <>
                <section className="rounded-md border border-[#E5E7EB] bg-white p-3">
                  <p className="text-sm text-[#111827]"><strong>Sede:</strong> {lote.direccion || '—'}</p>
                  <p className="text-sm text-[#111827]"><strong>Contacto:</strong> {lote.contacto || '—'} · {lote.telefono_email || '—'}</p>
                  <p className="mt-2 text-sm font-semibold text-[#166534]">{hechas} / {total} programadas</p>
                  <div className="mt-1 h-2 rounded-full bg-[#E5E7EB] overflow-hidden">
                    <div className="h-full bg-[#16A34A]" style={{ width: `${total ? Math.round((hechas / total) * 100) : 0}%` }} />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" className="text-xs font-semibold text-[#B45309]" onClick={() => { setAccion('devolver'); setPaso(1); setMotivo('') }}>
                      Devolver pendientes a Por corregir
                    </button>
                    <button type="button" className="text-xs font-semibold text-[#B91C1C]" onClick={() => { setAccion('cancelar'); setPaso(1); setMotivo('') }}>
                      Cancelar pendientes del lote
                    </button>
                  </div>
                </section>

                {accion && (
                  <section className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-3 space-y-2" data-testid="lote-confirmacion-secundaria">
                    {paso === 1 ? (
                      <>
                        <p className="text-sm font-semibold text-[#78350F]">
                          {accion === 'devolver'
                            ? 'Vas a devolver solo las fechas aún no programadas.'
                            : 'Vas a cancelar solo las fechas aún no programadas.'}
                        </p>
                        <textarea
                          value={motivo}
                          onChange={(e) => setMotivo(e.target.value)}
                          rows={2}
                          placeholder={accion === 'devolver' ? 'Motivo obligatorio' : 'Motivo (opcional)'}
                          className="field-input resize-none"
                        />
                        <div className="flex justify-end gap-2">
                          <button type="button" className="text-sm font-semibold" onClick={() => setAccion(null)}>Volver</button>
                          <button type="button" className="rounded-md bg-[#1A6B3A] px-3 py-1.5 text-sm font-semibold text-white" onClick={() => setPaso(2)}>
                            Continuar
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <p className="text-sm font-semibold text-[#78350F]">¿Confirmas esta acción sobre las fechas pendientes?</p>
                        <div className="flex justify-end gap-2">
                          <button type="button" className="text-sm font-semibold" onClick={() => setPaso(1)}>Volver</button>
                          <button
                            type="button"
                            className={accion === 'cancelar' ? BTN_CANCEL : 'rounded-md bg-[#1A6B3A] px-3 py-1.5 text-sm font-semibold text-white'}
                            onClick={confirmarAccion}
                            disabled={enviando}
                          >
                            {accion === 'cancelar' ? 'Sí, cancelar' : 'Sí, devolver'}
                          </button>
                        </div>
                      </>
                    )}
                  </section>
                )}

                {grupos.map((grupo) => (
                  <section key={grupo.clave} className="rounded-md border border-[#E5E7EB] bg-white">
                    <p className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-[#64748B] border-b border-[#F1F5F9]">
                      {etiquetaMes(grupo.clave)} ({grupo.items.length})
                    </p>
                    <div className="divide-y divide-[#F1F5F9]">
                      {grupo.items.map((fecha) => (
                        <div key={fecha.id} className="p-3 space-y-2" data-testid={`lote-fecha-${fecha.id}`}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-[#111827]">
                              {formatFechaLarga(fecha.fecha)} · {diaSemana(fecha.fecha)}
                            </p>
                            <div className="flex items-center gap-2">
                              <TimePicker
                                value={(horas[fecha.id]?.hora_inicio) || fecha.hora_inicio}
                                onChange={(v) => setHoras((prev) => ({ ...prev, [fecha.id]: { ...(prev[fecha.id] || {}), hora_inicio: v } }))}
                              />
                              <TimePicker
                                value={(horas[fecha.id]?.hora_fin) || fecha.hora_fin}
                                onChange={(v) => setHoras((prev) => ({ ...prev, [fecha.id]: { ...(prev[fecha.id] || {}), hora_fin: v } }))}
                              />
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {recreadores.map((r) => {
                              const activo = (asignacion[fecha.id] || []).includes(r.id)
                              return (
                                <button
                                  key={r.id}
                                  type="button"
                                  onClick={() => toggleRecreador(fecha.id, r.id)}
                                  className={`rounded-full border px-2 py-1 text-[11px] font-semibold ${
                                    activo ? 'bg-[#1A6B3A] text-white border-[#1A6B3A]' : 'bg-white text-[#334155] border-[#E5E7EB]'
                                  }`}
                                >
                                  {r.full_name || r.username}
                                </button>
                              )
                            })}
                          </div>
                          {errorFecha[fecha.id] && (
                            <p className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2 py-1.5 text-xs text-[#B91C1C]" role="alert">
                              {errorFecha[fecha.id]}
                            </p>
                          )}
                          {okFecha[fecha.id] && (
                            <p className="text-xs font-semibold text-[#166534]">Fecha programada y desacoplada como solicitud individual.</p>
                          )}
                          <button
                            type="button"
                            data-testid={`programar-fecha-${fecha.id}`}
                            onClick={() => programar(fecha)}
                            className="rounded-md bg-[#1A6B3A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#14532D]"
                          >
                            Programar fecha
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                ))}

                <section className="rounded-md border border-[#E5E7EB] bg-white">
                  <button type="button" className="w-full px-3 py-2 text-left text-sm font-semibold text-[#111827]" onClick={() => setVerProgramadas((v) => !v)}>
                    Ya programadas ({programadas.length})
                  </button>
                  {verProgramadas && (
                    <div className="border-t border-[#F1F5F9] divide-y divide-[#F1F5F9]">
                      {programadas.map((fecha) => (
                        <div key={fecha.id} className="px-3 py-2 text-sm text-[#334155]">
                          {formatFechaLarga(fecha.fecha)} · {(fecha.recreadores_asignados || []).map((r) => r.full_name || r.username).join(', ') || 'Sin recreador'}
                          <span className="ml-2 text-[11px] text-[#64748B]">Solicitud individual #{fecha.id}</span>
                        </div>
                      ))}
                      {programadas.length === 0 && <p className="px-3 py-2 text-xs text-[#64748B]">Aún no hay fechas programadas.</p>}
                    </div>
                  )}
                </section>
              </>
            )}
          </div>

          <div className="shrink-0 border-t border-[#E5E7EB] bg-white px-4 py-3 flex justify-end">
            <button type="button" onClick={requestClose} className={BTN_CANCEL}>Cancelar</button>
          </div>
        </div>
      )}
    </ModalOverlay>
  )
}
