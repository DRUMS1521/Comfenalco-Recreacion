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

function etiquetaMesCorta(clave) {
  return etiquetaMes(clave)
}

export default function ProgramarLoteModal({ loteId, onClose, onSuccess }) {
  const [lote, setLote] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [pestana, setPestana] = useState('pendientes')
  const [seleccionId, setSeleccionId] = useState(null)
  const [horaInicio, setHoraInicio] = useState('')
  const [horaFin, setHoraFin] = useState('')
  const [disponibles, setDisponibles] = useState([])
  const [seleccionados, setSeleccionados] = useState([])
  const [error, setError] = useState('')
  const [accion, setAccion] = useState(null)
  const [motivo, setMotivo] = useState('')
  const [paso, setPaso] = useState(1)
  const [enviando, setEnviando] = useState(false)
  const [panelMes, setPanelMes] = useState(null)
  const [libresMarcadas, setLibresMarcadas] = useState([])
  const [pasoMes, setPasoMes] = useState(1)

  const cargar = async (mantenerId) => {
    setCargando(true)
    try {
      const { data } = await api.get(`/lotes/${loteId}`)
      setLote(data)
      const pendientes = (data.fechas || []).filter((f) => f.estado === 'pendiente')
      const actual = pendientes.find((f) => f.id === mantenerId) || pendientes[0] || null
      setSeleccionId(actual?.id || null)
      if (actual) {
        setHoraInicio(actual.hora_inicio)
        setHoraFin(actual.hora_fin)
      }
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
  const seleccion = pendientes.find((f) => f.id === seleccionId) || null
  const grupos = agruparFechasPorMes(pendientes)
  const total = lote?.total_fechas || 0
  const hechas = lote?.programadas || 0
  const mesSeleccion = seleccion?.fecha?.slice(0, 7)
  const pendientesMes = pendientes.filter((f) => f.fecha?.startsWith(mesSeleccion || ''))

  const cargarDisponibilidad = async (solicitudId, inicio, fin) => {
    if (!solicitudId) {
      setDisponibles([])
      return
    }
    try {
      const { data } = await api.get(`/lotes/${loteId}/disponibilidad`, {
        params: { solicitud_id: solicitudId, hora_inicio: inicio, hora_fin: fin },
      })
      setDisponibles(data.recreadores || [])
      setSeleccionados((prev) => prev.filter((id) => (data.recreadores || []).some((r) => r.id === id && r.disponible)))
    } catch (e) {
      notify.apiError(e, 'No se pudo consultar la disponibilidad')
    }
  }

  useEffect(() => {
    if (!seleccion) return
    cargarDisponibilidad(seleccion.id, horaInicio || seleccion.hora_inicio, horaFin || seleccion.hora_fin)
  }, [seleccion?.id, horaInicio, horaFin])

  const elegirFecha = (fecha) => {
    setSeleccionId(fecha.id)
    setHoraInicio(fecha.hora_inicio)
    setHoraFin(fecha.hora_fin)
    setSeleccionados([])
    setError('')
    setPanelMes(null)
    setPestana('pendientes')
  }

  const toggleRecreador = (rec) => {
    if (!rec.disponible) return
    setSeleccionados((prev) => (prev.includes(rec.id) ? prev.filter((id) => id !== rec.id) : [...prev, rec.id]))
  }

  const programarEsta = async () => {
    if (!seleccion) return
    if (!seleccionados.length) {
      setError('Selecciona al menos un recreador disponible')
      return
    }
    setError('')
    try {
      await api.post(`/lotes/${loteId}/programar-fecha/${seleccion.id}`, {
        recreador_ids: seleccionados,
        hora_inicio: horaInicio,
        hora_fin: horaFin,
      })
      notify.success('Fecha programada')
      const siguientes = pendientes.filter((f) => f.id !== seleccion.id)
      await cargar(siguientes[0]?.id)
      setSeleccionados([])
      onSuccess?.()
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo programar la fecha'))
    }
  }

  const abrirMes = async () => {
    if (!seleccionados.length || !mesSeleccion) return
    try {
      const { data } = await api.get(`/lotes/${loteId}/disponibilidad-mes`, {
        params: { mes: mesSeleccion, recreador_ids: seleccionados.join(',') },
      })
      setPanelMes(data)
      setLibresMarcadas((data.libres || []).map((f) => f.solicitud_id))
      setPasoMes(1)
    } catch (e) {
      notify.apiError(e, 'No se pudieron revisar las fechas del mes')
    }
  }

  const confirmarMes = async () => {
    if (!libresMarcadas.length) {
      notify.error('Selecciona al menos una fecha libre')
      return
    }
    setEnviando(true)
    try {
      await api.post(`/lotes/${loteId}/programar-mes`, {
        solicitud_ids: libresMarcadas,
        recreador_ids: seleccionados,
      })
      notify.success('Fechas libres programadas')
      setPanelMes(null)
      await cargar()
      onSuccess?.()
    } catch (e) {
      notify.apiError(e, 'No se pudieron programar las fechas del mes')
    } finally {
      setEnviando(false)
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

  const libres = disponibles.filter((r) => r.disponible)
  const ocupados = disponibles.filter((r) => !r.disponible)

  return (
    <ModalOverlay onClose={onClose} isSubmitting={enviando} labelledBy="programar-lote-titulo">
      {({ requestClose }) => (
        <div className="modal-panel bg-white border border-[#E5E7EB] w-[95vw] max-w-5xl max-h-[92dvh] flex flex-col overflow-hidden rounded-md" data-testid="programar-lote-modal">
          <div className="bg-[#0F172A] border-b-2 border-[#1A6B3A] px-4 sm:px-5 py-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#86EFAC]">Programar fechas</p>
              <h2 id="programar-lote-titulo" className="text-white font-bold text-base sm:text-lg mt-1 truncate">
                {lote?.empresa || 'Lote masivo'} · {lote?.codigo}
              </h2>
              <p className="text-slate-300 text-xs mt-0.5 truncate">
                {lote?.tipo_servicio} · {lote?.direccion || lote?.municipio} · {lote?.contacto} · {lote?.telefono_email}
              </p>
              <p className="mt-2 text-xs font-semibold text-[#86EFAC]">{hechas} / {total} programadas</p>
              <div className="mt-1 h-1.5 w-48 max-w-full rounded-full bg-white/15 overflow-hidden">
                <div className="h-full bg-[#16A34A]" style={{ width: `${total ? Math.round((hechas / total) * 100) : 0}%` }} />
              </div>
            </div>
            <button type="button" onClick={requestClose} className="text-slate-300 hover:text-white p-1" aria-label="Cerrar modal">
              ×
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto bg-[#F8FAFC]">
            {cargando || !lote ? (
              <p className="p-4 text-sm text-[#64748B]">Cargando lote…</p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-[38%_62%] min-h-full">
                <aside className="border-b lg:border-b-0 lg:border-r border-[#E5E7EB] bg-white p-3 space-y-3">
                  <div className="grid grid-cols-2 gap-1 rounded-md bg-[#F8FAFC] p-1">
                    <button type="button" data-testid="tab-pendientes" onClick={() => setPestana('pendientes')} className={`rounded-md px-2 py-1.5 text-xs font-semibold ${pestana === 'pendientes' ? 'bg-[#1A6B3A] text-white' : 'text-[#334155]'}`}>
                      Pendientes ({pendientes.length})
                    </button>
                    <button type="button" data-testid="tab-programadas" onClick={() => setPestana('programadas')} className={`rounded-md px-2 py-1.5 text-xs font-semibold ${pestana === 'programadas' ? 'bg-[#1A6B3A] text-white' : 'text-[#334155]'}`}>
                      Ya programadas ({programadas.length})
                    </button>
                  </div>

                  {pestana === 'pendientes' ? (
                    <div className="space-y-3 max-h-[52dvh] overflow-y-auto">
                      {grupos.map((grupo) => (
                        <section key={grupo.clave}>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] mb-1">
                            {etiquetaMesCorta(grupo.clave)} ({grupo.items.length})
                          </p>
                          <div className="space-y-1">
                            {grupo.items.map((fecha) => (
                              <button
                                key={fecha.id}
                                type="button"
                                data-testid={`lote-fecha-${fecha.id}`}
                                onClick={() => elegirFecha(fecha)}
                                className={`w-full rounded-md border px-2.5 py-2 text-left ${
                                  seleccionId === fecha.id ? 'border-[#1A6B3A] bg-[#ECFDF5]' : 'border-[#E5E7EB] bg-white'
                                }`}
                              >
                                <p className="text-sm font-semibold text-[#111827]">{formatFechaLarga(fecha.fecha)}</p>
                                <p className="text-[11px] text-[#64748B] capitalize">{diaSemana(fecha.fecha)} · {formatHora(fecha.hora_inicio)} – {formatHora(fecha.hora_fin)}</p>
                              </button>
                            ))}
                          </div>
                        </section>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[52dvh] overflow-y-auto">
                      {programadas.map((fecha) => (
                        <div key={fecha.id} className="rounded-md border border-[#E5E7EB] px-2.5 py-2">
                          <p className="text-sm font-semibold text-[#111827]">{formatFechaLarga(fecha.fecha)}</p>
                          <p className="text-[11px] text-[#64748B]">{formatHora(fecha.hora_inicio)} · {(fecha.recreadores_asignados || []).map((r) => r.full_name || r.username).join(', ')}</p>
                          <span className="mt-1 inline-flex rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-bold text-[#166534]">Individual · Programada</span>
                        </div>
                      ))}
                    </div>
                  )}
                </aside>

                <section className="p-3 sm:p-4 space-y-3">
                  {seleccion ? (
                    <>
                      <div>
                        <p className="text-sm font-semibold text-[#111827]">{formatFechaLarga(seleccion.fecha)}</p>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <label>
                            <span className="field-label">Hora inicio</span>
                            <TimePicker value={horaInicio} onChange={setHoraInicio} />
                          </label>
                          <label>
                            <span className="field-label">Hora fin</span>
                            <TimePicker value={horaFin} onChange={setHoraFin} />
                          </label>
                        </div>
                      </div>

                      <div data-testid="selector-disponibilidad">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] mb-2">Disponibles</p>
                        <div className="flex flex-wrap gap-2">
                          {libres.map((rec) => {
                            const activo = seleccionados.includes(rec.id)
                            return (
                              <button
                                key={rec.id}
                                type="button"
                                data-testid={`recreador-disponible-${rec.id}`}
                                onClick={() => toggleRecreador(rec)}
                                className={`rounded-md border px-2.5 py-2 text-left ${activo ? 'border-[#1A6B3A] bg-[#ECFDF5]' : 'border-[#E5E7EB] bg-white'}`}
                              >
                                <span className="flex items-center gap-1.5 text-sm font-semibold text-[#111827]">
                                  <span className="h-2 w-2 rounded-full bg-[#16A34A]" />
                                  {rec.nombre}
                                </span>
                                <span className="block text-[11px] text-[#64748B]">{rec.horas_semana}h esta semana</span>
                              </button>
                            )
                          })}
                          {libres.length === 0 && <p className="text-xs text-[#64748B]">No hay recreadores libres en este horario.</p>}
                        </div>
                        {ocupados.length > 0 && (
                          <>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] mt-3 mb-2">Ocupados</p>
                            <div className="flex flex-wrap gap-2">
                              {ocupados.map((rec) => (
                                <div
                                  key={rec.id}
                                  data-testid={`recreador-ocupado-${rec.id}`}
                                  className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-2 opacity-80"
                                >
                                  <p className="text-sm font-semibold text-[#7F1D1D]">{rec.nombre}</p>
                                  <span className="mt-1 inline-flex rounded-full bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-bold text-[#B91C1C]">
                                    Ocupado · {formatHora(rec.conflicto?.hora_inicio)}–{formatHora(rec.conflicto?.hora_fin)} ({rec.conflicto?.empresa})
                                  </span>
                                </div>
                              ))}
                            </div>
                          </>
                        )}
                      </div>

                      {error && <p className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2 py-1.5 text-xs text-[#B91C1C]" role="alert">{error}</p>}

                      <button
                        type="button"
                        data-testid="programar-esta-fecha"
                        onClick={programarEsta}
                        className="rounded-md bg-[#1A6B3A] px-3 py-2 text-sm font-semibold text-white hover:bg-[#14532D]"
                      >
                        Programar esta fecha
                      </button>

                      {seleccionados.length > 0 && pendientesMes.length > 1 && !panelMes && (
                        <button
                          type="button"
                          data-testid="ver-fechas-libres-mes"
                          onClick={abrirMes}
                          className="ml-2 rounded-md border border-[#1A6B3A] px-3 py-2 text-sm font-semibold text-[#1A6B3A]"
                        >
                          Ver fechas libres de {etiquetaMes(mesSeleccion)} para esta selección
                        </button>
                      )}

                      {panelMes && (
                        <div className="rounded-md border border-[#E5E7EB] bg-white p-3 space-y-2" data-testid="panel-fechas-libres-mes">
                          <p className="text-sm font-semibold text-[#111827]">Fechas libres de {etiquetaMes(panelMes.mes)}</p>
                          {(panelMes.libres || []).map((fecha) => (
                            <label key={fecha.solicitud_id} className="flex items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                checked={libresMarcadas.includes(fecha.solicitud_id)}
                                onChange={() => setLibresMarcadas((prev) => (
                                  prev.includes(fecha.solicitud_id)
                                    ? prev.filter((id) => id !== fecha.solicitud_id)
                                    : [...prev, fecha.solicitud_id]
                                ))}
                              />
                              Libre · {formatFechaLarga(fecha.fecha)} · {formatHora(fecha.hora_inicio)}
                            </label>
                          ))}
                          {(panelMes.con_choque || []).map((fecha) => (
                            <div key={fecha.solicitud_id} className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2 py-1.5 text-xs text-[#B91C1C]" data-testid={`fecha-choque-${fecha.solicitud_id}`}>
                              Choque · {formatFechaLarga(fecha.fecha)} · {(fecha.choques || []).map((c) => `${c.nombre} con ${c.empresa}`).join('; ')}
                            </div>
                          ))}
                          {pasoMes === 1 ? (
                            <div className="flex justify-end gap-2">
                              <button type="button" className="text-sm font-semibold" onClick={() => setPanelMes(null)}>Volver</button>
                              <button type="button" className="rounded-md bg-[#1A6B3A] px-3 py-1.5 text-sm font-semibold text-white" onClick={() => setPasoMes(2)}>
                                Continuar
                              </button>
                            </div>
                          ) : (
                            <div className="flex justify-end gap-2">
                              <button type="button" className="text-sm font-semibold" onClick={() => setPasoMes(1)}>Volver</button>
                              <button type="button" data-testid="confirmar-programar-mes" className="rounded-md bg-[#1A6B3A] px-3 py-1.5 text-sm font-semibold text-white" onClick={confirmarMes}>
                                Sí, programar {libresMarcadas.length} fechas libres
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="text-sm text-[#64748B]">No quedan fechas pendientes en este lote.</p>
                  )}
                </section>
              </div>
            )}
          </div>

          {accion && (
            <div className="border-t border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 space-y-2" data-testid="lote-confirmacion-secundaria">
              {paso === 1 ? (
                <>
                  <p className="text-sm font-semibold text-[#78350F]">
                    {accion === 'devolver'
                      ? 'Vas a devolver solo las fechas aún no programadas.'
                      : 'Vas a cancelar solo las fechas aún no programadas.'}
                  </p>
                  <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} placeholder={accion === 'devolver' ? 'Motivo obligatorio' : 'Motivo (opcional)'} className="field-input resize-none" />
                  <div className="flex justify-end gap-2">
                    <button type="button" className="text-sm font-semibold" onClick={() => setAccion(null)}>Volver</button>
                    <button type="button" className="rounded-md bg-[#1A6B3A] px-3 py-1.5 text-sm font-semibold text-white" onClick={() => setPaso(2)}>Continuar</button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold text-[#78350F]">¿Confirmas esta acción sobre las fechas pendientes?</p>
                  <div className="flex justify-end gap-2">
                    <button type="button" className="text-sm font-semibold" onClick={() => setPaso(1)}>Volver</button>
                    <button type="button" className={accion === 'cancelar' ? BTN_CANCEL : 'rounded-md bg-[#1A6B3A] px-3 py-1.5 text-sm font-semibold text-white'} onClick={confirmarAccion} disabled={enviando}>
                      {accion === 'cancelar' ? 'Sí, cancelar' : 'Sí, devolver'}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="shrink-0 border-t border-[#E5E7EB] bg-white px-4 py-3 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="devolver-pendientes"
                onClick={() => { setAccion('devolver'); setPaso(1); setMotivo('') }}
                className="inline-flex items-center justify-center rounded-md border border-[#D97706] bg-[#FFFBEB] px-3 py-2 text-sm font-semibold text-[#B45309]"
              >
                Devolver pendientes
              </button>
              <button
                type="button"
                data-testid="cancelar-pendientes"
                onClick={() => { setAccion('cancelar'); setPaso(1); setMotivo('') }}
                className={BTN_CANCEL}
              >
                Cancelar pendientes
              </button>
            </div>
            <button
              type="button"
              onClick={requestClose}
              className="inline-flex items-center justify-center rounded-md border border-[#E5E7EB] bg-white px-4 py-2 text-sm font-semibold text-[#334155]"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
    </ModalOverlay>
  )
}
