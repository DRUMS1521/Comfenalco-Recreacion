import { useState, useEffect } from 'react'
import { CalendarCheck, Check, ChevronRight, Trash2, Undo2 } from 'lucide-react'
import api from '../services/api'
import { calcHours, LIMITE_HORAS } from '../utils/hours'
import { formatHora } from '../utils/timeFormat'
import {
  formatDuracionHoras,
  horarioRecreador,
  sumarMinutos,
} from '../utils/horarioAjustado'
import TimePicker from './TimePicker'
import AlertBanner from './ui/AlertBanner'
import ModalOverlay from './ui/ModalOverlay'
import { isFormDirty } from './ui/useModalDismiss'
import { BTN_CANCEL } from './ui/btnCancel'
import { formatFechaCorta, formatFechaLarga, formatSemanaRango } from '../comercial/fechas'
import ComfenalcoLoader from './ui/ComfenalcoLoader'
import { getErrorMessage } from '../utils/apiError'
import {
  ESTADOS_DESTINO,
  destinoNuevoLabel,
  destinoPorDefecto,
  destinoSeleccionable,
  esEstadoActual,
  etiquetaContinuarDestino,
  etiquetaEstado,
  hayDestinoNuevo,
  notaContextual,
  subtituloDestino,
  subtituloModal,
  tonoDestino,
} from './estadoModalUi'

const ESTADO_CONFIG = {
  pendiente:       { label: 'Pendiente',    color: 'bg-[#B45309]', text: 'text-[#B45309]', bg: 'bg-[#FFFBEB] border-[#FDE68A]' },
  programado:      { label: 'Programado',   color: 'bg-[#1A6B3A]',   text: 'text-[#166534]',   bg: 'bg-[#ECFDF5] border-[#BBF7D0]' },
  'por corregir':  { label: 'Por Corregir', color: 'bg-[#D97706]', text: 'text-[#B45309]', bg: 'bg-[#FFFBEB] border-[#FDE68A]' },
  eliminado:       { label: 'Cancelar solicitud', color: 'bg-[#B91C1C]',    text: 'text-[#B91C1C]',    bg: 'bg-[#FEF2F2] border-[#FECACA]' },
  'reprogramacion por aprobar': { label: 'Reprogramación por aprobar', color: 'bg-[#1D4ED8]', text: 'text-[#1D4ED8]', bg: 'bg-[#EFF6FF] border-[#BFDBFE]' },
}

const ICONO_DESTINO = {
  programado: CalendarCheck,
  'por corregir': Undo2,
}

const BTN_CERRAR =
  'estado-cerrar inline-flex w-full items-center justify-center rounded-md border border-[#CBD5E1] bg-[#F1F5F9] px-4 py-2.5 text-sm font-semibold text-[#334155] hover:bg-[#E2E8F0]'

function primerValor(...valores) {
  for (const v of valores) {
    if (v !== null && v !== undefined && String(v).trim()) return String(v).trim()
  }
  return ''
}

function sucursalDe(solicitud) {
  return solicitud?.sucursal && typeof solicitud.sucursal === 'object' ? solicitud.sucursal : null
}

function nombreSucursal(solicitud) {
  const suc = sucursalDe(solicitud)
  const nombre = primerValor(solicitud?.sucursal_nombre, suc?.nombre)
  if (nombre) return nombre
  if (solicitud?.empresa_id && !suc) return 'Sede principal'
  return ''
}

function FilaResumen({ label, value }) {
  if (!value) return null
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="text-sm text-slate-800 font-medium break-words">{value}</p>
    </div>
  )
}

// Tipos con los que se clasifica el exceso sobre el límite semanal.
const TIPOS_HORA_EXTRA = [
  { value: 'diurnas',     label: 'Extras diurnas',     desc: 'Exceso en jornada diurna' },
  { value: 'dominicales', label: 'Extras dominicales', desc: 'Exceso en domingo' },
  { value: 'festivas',    label: 'Extras festivas',    desc: 'Exceso en día festivo' },
]


export default function EstadoModal({ solicitud, onClose, onConfirm }) {
  const [selected, setSelected]         = useState(() => destinoPorDefecto(solicitud.estado))
  const [paso, setPaso]                 = useState('destino')
  // IDs seleccionados (multi-select)
  const [selectedIds, setSelectedIds]   = useState(
    solicitud.recreadores_asignados?.map((r) => r.id) ||
    (solicitud.recreador_id ? [solicitud.recreador_id] : [])
  )
  const [recreadores, setRecreadores]   = useState([])
  const [loadingRec, setLoadingRec]     = useState(false)
  // Horas de la semana y conflictos por recreador, resueltos por el servidor
  // (GET /solicitudes/{id}/validacion). Antes se calculaban en el navegador y
  // exigían tener descargadas TODAS las solicitudes.
  const [validaciones, setValidaciones] = useState({})
  const [limiteHoras, setLimiteHoras]   = useState(LIMITE_HORAS)
  const [semanaDesde, setSemanaDesde]   = useState(null)
  const [semanaHasta, setSemanaHasta]   = useState(null)
  const [confirming, setConfirming]         = useState(false)
  const [showCountWarning, setShowCountWarning] = useState(false)
  // Clasificación del exceso por recreador: { [recreadorId]: { tipo, horas } }.
  // Antes solo había un tipo único por solicitud, sin cantidad.
  const [clasificaciones, setClasificaciones] = useState(() => {
    const inicial = {}
    ;(solicitud.horas_extra_clasificadas || []).forEach((h) => {
      inicial[h.recreador_id] = { tipo: h.tipo, horas: String(h.horas) }
    })
    return inicial
  })
  const [loading, setLoading]           = useState(false)
  const [errorGuardado, setErrorGuardado] = useState('')
  const [motivo, setMotivo]             = useState('')
  const jornadaInicial = horarioRecreador(solicitud)
  const [horaInicio, setHoraInicio]     = useState(jornadaInicial.inicio)
  const [horaFin, setHoraFin]           = useState(jornadaInicial.fin)
  const [motivoHorario, setMotivoHorario] = useState('')
  const [horarioAbierto, setHorarioAbierto] = useState(false)
  const [initialSnapshot] = useState(() => ({
    selected: destinoPorDefecto(solicitud.estado),
    selectedIds: solicitud.recreadores_asignados?.map((r) => r.id) ||
      (solicitud.recreador_id ? [solicitud.recreador_id] : []),
    motivo: '',
    horaInicio: jornadaInicial.inicio,
    horaFin: jornadaInicial.fin,
    motivoHorario: '',
  }))
  const [clasifTouched, setClasifTouched] = useState(false)

  const needsRecreador = selected === 'programado'

  const horarioValido = Boolean(horaInicio && horaFin && horaFin > horaInicio)
  const horarioCambiado = needsRecreador && (
    horaInicio !== (solicitud.hora_inicio || '') || horaFin !== (solicitud.hora_fin || '')
  )
  const horasEvento = calcHours(solicitud.hora_inicio, solicitud.hora_fin)
  const horasNuevasServidor = validaciones[selectedIds[0]]?.horas_nuevas
  const horasNuevas = horarioValido
    ? (horasNuevasServidor ?? calcHours(horaInicio, horaFin))
    : 0
  const aplicarDuracion = (horas) => {
    if (!horaInicio) return
    setHoraFin(sumarMinutos(horaInicio, Math.round(horas * 60)))
  }
  const restaurarHorario = () => {
    setHoraInicio(solicitud.hora_inicio || '')
    setHoraFin(solicitud.hora_fin || '')
    setMotivoHorario('')
  }

  useEffect(() => {
    if (selected !== 'programado' || paso !== 'detalle') return
    let cancelado = false
    setLoadingRec(true)
    api.get('/auth/recreadores')
      .then(({ data }) => {
        if (cancelado) return data
        setRecreadores(data)
        return data
      })
      .then((lista) => {
        if (cancelado || !lista?.length) return
        if (!horaInicio || !horaFin || horaFin <= horaInicio) {
          setValidaciones({})
          return
        }
        // Recalcula horas y conflictos contra el horario que se está editando.
        return api.get(`/solicitudes/${solicitud.id}/validacion`, {
          params: {
            recreador_ids: lista.map((r) => r.id).join(','),
            hora_inicio_recreador: horaInicio,
            hora_fin_recreador: horaFin,
          },
        }).then(({ data }) => {
          if (cancelado) return
          const mapa = {}
          data.recreadores.forEach((v) => { mapa[v.id] = v })
          setValidaciones(mapa)
          if (data.limite_horas) setLimiteHoras(data.limite_horas)
          if (data.semana_desde) setSemanaDesde(data.semana_desde)
          if (data.semana_hasta) setSemanaHasta(data.semana_hasta)
        })
      })
      .catch(() => {})
      .finally(() => { if (!cancelado) setLoadingRec(false) })
    return () => { cancelado = true }
  }, [selected, paso, solicitud.id, horaInicio, horaFin])

  const toggleRecreador = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    )
  }

  const setClasificacion = (id, campo, valor) => {
    setClasifTouched(true)
    setClasificaciones((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || { tipo: '', horas: '' }), [campo]: valor },
    }))
  }

  const horasDe = (id) => validaciones[id]?.horas_semana ?? 0
  const conflictosDe = (id) => validaciones[id]?.conflictos ?? []

  // Verificar exceso para cualquiera de los seleccionados
  const excedencias = selectedIds.map((id) => {
    const v = validaciones[id]
    const actual = horasDe(id)
    const total  = v ? v.total : actual + horasNuevas
    const rec    = recreadores.find((r) => r.id === id)
    return {
      id,
      nombre: v?.nombre || rec?.full_name || rec?.username || `#${id}`,
      actual,
      total,
      excede: v ? v.excede_limite : total > limiteHoras,
      // Horas que sobran: es el valor por defecto que se propone clasificar.
      exceso: v?.exceso_horas ?? Math.max(0, Number((total - limiteHoras).toFixed(2))),
    }
  })
  const hayExceso   = excedencias.some((e) => e.excede)
  const excedidos   = excedencias.filter((e) => e.excede)

  // Al detectarse un exceso se propone la cantidad sobrante como valor inicial
  // (el admin puede ajustarla) y el tipo queda por elegir.
  useEffect(() => {
    if (!hayExceso) return
    setClasificaciones((prev) => {
      let cambios = null
      excedidos.forEach((e) => {
        if (!prev[e.id]) {
          cambios = cambios || { ...prev }
          cambios[e.id] = { tipo: '', horas: String(e.exceso ?? 0) }
        }
      })
      return cambios || prev
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hayExceso, excedidos.map((e) => `${e.id}:${e.exceso}`).join(',')])


  // Conflictos de horario para recreadores seleccionados (los calcula el servidor)
  const conflictos = selectedIds
    .map((id) => {
      const lista = conflictosDe(id)
      const rec = recreadores.find((r) => r.id === id)
      return {
        id,
        nombre: validaciones[id]?.nombre || rec?.full_name || rec?.username || `#${id}`,
        conflicto: lista[0] || null,
      }
    })
    .filter((c) => c.conflicto)
  const hayConflicto = conflictos.length > 0

  // Cada recreador que se pasa del límite debe tener tipo y cantidad de horas.
  const clasificacionCompleta = excedidos.every((e) => {
    const c = clasificaciones[e.id]
    return c?.tipo && Number(c.horas) > 0
  })

  // Clasificar un exceso pendiente también es un cambio válido, aunque el estado
  // y la asignación sigan iguales. Sin esto, el exceso de una actividad YA
  // programada no se podía guardar nunca (el botón Continuar quedaba bloqueado).
  const clasificacionCambiada = excedidos.some((e) => {
    const c = clasificaciones[e.id]
    if (!c?.tipo || !(Number(c.horas) > 0)) return false
    const guardada = (solicitud.horas_extra_clasificadas || []).find(
      (h) => h.recreador_id === e.id && h.tipo === c.tipo
    )
    return !guardada || Number(guardada.horas) !== Number(c.horas)
  })

  const cambioAsignacion = needsRecreador &&
    JSON.stringify([...selectedIds].sort()) !== JSON.stringify(
      (solicitud.recreadores_asignados?.map((r) => r.id) || []).sort()
    )
  const changed = selected !== solicitud.estado || cambioAsignacion || clasificacionCambiada || horarioCambiado
  const canContinue = changed && (!needsRecreador || selectedIds.length > 0) && (!needsRecreador || horarioValido)
  const necesitaMotivo = selected === 'por corregir'
  const canProceed  = canContinue && (!hayExceso || clasificacionCompleta) && (!necesitaMotivo || motivo.trim()) && !hayConflicto

  const isDirty = isFormDirty(
    { selected, selectedIds: [...selectedIds].sort(), motivo, horaInicio, horaFin, motivoHorario },
    {
      selected: initialSnapshot.selected,
      selectedIds: [...initialSnapshot.selectedIds].sort(),
      motivo: initialSnapshot.motivo,
      horaInicio: initialSnapshot.horaInicio,
      horaFin: initialSnapshot.horaFin,
      motivoHorario: initialSnapshot.motivoHorario,
    },
  ) || clasifTouched || confirming || showCountWarning || paso === 'detalle'

  const selectedRecreadores = recreadores.filter((r) => selectedIds.includes(r.id))
  const cfg = ESTADO_CONFIG[selected]
  const fmt = (h) => (h % 1 === 0 ? String(h) : Number(h).toFixed(1))

  const handleContinueDestino = () => {
    if (!hayDestinoNuevo(selected, solicitud.estado)) return
    if (selected === 'programado' || selected === 'por corregir') {
      setPaso('detalle')
      return
    }
    setConfirming(true)
  }

  const handleEliminar = () => {
    setSelected('eliminado')
    setPaso('destino')
    setShowCountWarning(false)
    setConfirming(true)
  }

  const handleContinue = () => {
    if (needsRecreador && selectedIds.length < Number(solicitud.cantidad_recreadores)) {
      setShowCountWarning(true)
      setConfirming(true)
    } else {
      setConfirming(true)
    }
  }

  const handleConfirm = async () => {
    setLoading(true)
    setErrorGuardado('')
    try {
      // Se envía la clasificación por recreador; el campo legado tipo_hora_extra
      // solo se conserva cuando todos coinciden en un mismo tipo.
      const horasExtra = hayExceso
        ? excedidos
            .filter((e) => clasificaciones[e.id]?.tipo && Number(clasificaciones[e.id].horas) > 0)
            .map((e) => ({
              recreador_id: e.id,
              tipo: clasificaciones[e.id].tipo,
              horas: Number(clasificaciones[e.id].horas),
            }))
        : null
      const tiposUsados = [...new Set((horasExtra || []).map((h) => h.tipo))]
      await onConfirm(
        solicitud.id,
        selected,
        needsRecreador && selectedIds.length > 0 ? selectedIds : null,
        tiposUsados.length === 1 ? tiposUsados[0] : null,
        horasExtra,
        necesitaMotivo ? motivo.trim() : null,
        needsRecreador
          ? {
              hora_inicio_recreador: horaInicio,
              hora_fin_recreador: horaFin,
              motivo_cambio_horario: horarioCambiado ? motivoHorario.trim() : '',
            }
          : null,
      )
      onClose()
    } catch (err) {
      setErrorGuardado(getErrorMessage(err, 'No se pudo actualizar el estado'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <ModalOverlay onClose={onClose} isDirty={isDirty} isSubmitting={loading}>
      {({ requestClose }) => (
      <div className="modal-panel estado-modal bg-white rounded-xl border border-ink-200 w-full max-w-md overflow-hidden overflow-x-hidden max-h-[90dvh] flex flex-col" data-testid="estado-modal">
        {/* Header */}
        <div className="estado-modal-header shrink-0">
          <div className="min-w-0">
            {solicitud?.id != null && solicitud.id !== '' && (
              <span className="estado-modal-badge" data-testid="estado-modal-badge">
                SOLICITUD #{solicitud.id}
              </span>
            )}
            <h3 className="estado-modal-title">Cambiar estado</h3>
            <p className="estado-modal-sub">{subtituloModal(solicitud)}</p>
          </div>
          <button type="button" onClick={requestClose} className="estado-modal-close" aria-label="Cerrar">
            <span aria-hidden="true">×</span>
          </button>
        </div>

        <div className="estado-modal-body flex-1 min-h-0 space-y-4 overflow-y-auto overflow-x-hidden overscroll-contain">
          {!confirming && paso === 'destino' ? (
            <>
              <div className="estado-transicion" data-testid="estado-transicion">
                <div className="estado-transicion-lado">
                  <span className="estado-transicion-kicker">Actual</span>
                  <span className={`estado-pill estado-pill--${tonoDestino(solicitud.estado)}`} data-testid="estado-actual-pill">
                    {etiquetaEstado(solicitud.estado)}
                  </span>
                </div>
                <span className="estado-transicion-flecha" aria-hidden="true">→</span>
                <div className="estado-transicion-lado is-nuevo">
                  <span className="estado-transicion-kicker">Nuevo</span>
                  <span
                    className={`estado-pill ${hayDestinoNuevo(selected, solicitud.estado) ? `estado-pill--${tonoDestino(selected)}` : 'estado-pill--neutro'}`}
                    data-testid="estado-nuevo-pill"
                  >
                    {destinoNuevoLabel(selected, solicitud.estado)}
                  </span>
                </div>
              </div>

              <div>
                <p className="estado-destino-label">Selecciona destino</p>
                <div className="estado-destino-grid grid-cols-2">
                  {ESTADOS_DESTINO.map((e) => {
                    const Icono = ICONO_DESTINO[e]
                    const actual = esEstadoActual(e, solicitud.estado)
                    const seleccionable = destinoSeleccionable(e, solicitud.estado)
                    const isActive = selected === e && hayDestinoNuevo(selected, solicitud.estado)
                    return (
                      <button
                        key={e}
                        type="button"
                        data-testid={`destino-${e.replace(' ', '-')}`}
                        disabled={!seleccionable}
                        onClick={() => { if (seleccionable) { setSelected(e); setConfirming(false) } }}
                        aria-pressed={isActive}
                        className={`estado-destino-card tono-${tonoDestino(e)}${isActive ? ' is-selected' : ''}${actual ? ' is-actual' : ''}`}
                      >
                        {actual && !isActive && (
                          <span className="estado-destino-actual" data-testid={`destino-${e.replace(' ', '-')}-actual`}>
                            ACTUAL
                          </span>
                        )}
                        {isActive && (
                          <span className="estado-destino-check" aria-hidden="true">
                            <Check className="estado-destino-check-icon" />
                          </span>
                        )}
                        <span className="estado-destino-icon-wrap">
                          <Icono className="estado-destino-icon" aria-hidden="true" />
                        </span>
                        <span className="estado-destino-nombre">{etiquetaEstado(e)}</span>
                        <span className="estado-destino-sub">{subtituloDestino(e, solicitud.estado)}</span>
                      </button>
                    )
                  })}
                </div>
                <p
                  className={`estado-nota tono-${hayDestinoNuevo(selected, solicitud.estado) ? tonoDestino(selected) : 'neutro'}`}
                  data-testid="nota-contextual"
                >
                  {notaContextual(selected, solicitud.estado)}
                </p>
              </div>

              <button
                type="button"
                className="estado-eliminar"
                data-testid="btn-eliminar-solicitud"
                onClick={handleEliminar}
              >
                <Trash2 className="estado-eliminar-icon" aria-hidden="true" />
                <span className="estado-eliminar-text">Cancelar solicitud</span>
                <ChevronRight className="estado-eliminar-chevron" aria-hidden="true" />
              </button>

              <button
                type="button"
                data-testid="btn-continuar-destino"
                onClick={handleContinueDestino}
                disabled={!hayDestinoNuevo(selected, solicitud.estado)}
                className={`estado-continuar${hayDestinoNuevo(selected, solicitud.estado) ? ` tono-${tonoDestino(selected)}` : ''}`}
              >
                {etiquetaContinuarDestino(selected, solicitud.estado)}
              </button>
              <button type="button" data-testid="btn-cerrar-destino" onClick={requestClose} className={BTN_CERRAR}>
                Cerrar
              </button>
            </>
          ) : !confirming ? (
            <>
              {necesitaMotivo && (
                <div>
                  <label className="field-label">Motivo de la devolución *</label>
                  <textarea
                    value={motivo}
                    onChange={(e) => setMotivo(e.target.value)}
                    rows={3}
                    placeholder="Explica por qué Recreación devuelve esta solicitud"
                    className={`field-input resize-none ${necesitaMotivo && !motivo.trim() ? 'border-red-500' : ''}`}
                  />
                  <p className="text-[11px] text-ink-400 mt-1">
                    Si la solicitud es comercial, vuelve al Gestor del promotor como Por corregir.
                  </p>
                  {!motivo.trim() && (
                    <p className="text-red-700 text-xs mt-1">Escribe el motivo de la devolución para continuar.</p>
                  )}
                </div>
              )}

              {/* Asignación de recreadores (multi-select) */}
              {needsRecreador && (
                <>
                <div className="rounded-md border border-primary-200 bg-[#F0FDF4] px-3 py-2.5 space-y-1">
                  <p className="text-sm font-semibold text-ink-900">
                    {formatFechaLarga(solicitud.fecha_evento)} · {formatHora(solicitud.hora_inicio)}
                    {solicitud.hora_fin ? ` – ${formatHora(solicitud.hora_fin)}` : ''}
                  </p>
                  <p className="text-xs text-primary-800">
                    Horas de la semana: {semanaDesde && semanaHasta
                      ? formatSemanaRango(semanaDesde, semanaHasta)
                      : 'calculando…'}
                  </p>
                  {solicitud.estado === 'reprogramacion por aprobar' && solicitud.reprogramaciones?.length > 0 && (() => {
                    const ultima = solicitud.reprogramaciones[solicitud.reprogramaciones.length - 1]
                    if (!ultima?.fecha_evento_anterior || ultima.fecha_evento_anterior === ultima.fecha_evento_nueva) return null
                    return (
                      <p className="text-xs text-[#14532D] font-medium">
                        Reprogramada: {formatFechaCorta(ultima.fecha_evento_anterior)} → {formatFechaCorta(ultima.fecha_evento_nueva)}
                      </p>
                    )
                  })()}
                </div>
                <div
                  data-testid="horario-evento"
                  className="rounded-md border border-ink-200 bg-white px-3 py-2.5 space-y-2.5 min-w-0 overflow-x-hidden"
                >
                  {!horarioAbierto ? (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between min-w-0">
                      <p className="text-xs text-ink-700 min-w-0 leading-snug">
                        <span>
                          Jornada recreador: {formatHora(horaInicio)} – {formatHora(horaFin)}
                          {' '}({formatDuracionHoras(horarioValido ? calcHours(horaInicio, horaFin) : horasEvento)})
                        </span>
                        {horarioCambiado && horarioValido && (
                          <span className="ml-1.5 inline-flex items-center rounded-full bg-[#F0FDF4] border border-primary-200 px-1.5 py-0.5 text-[10px] font-semibold text-primary-800">
                            {formatDuracionHoras(calcHours(horaInicio, horaFin))} · Ajustada
                          </span>
                        )}
                      </p>
                      <button
                        type="button"
                        data-testid="btn-ajustar-horario"
                        onClick={() => setHorarioAbierto(true)}
                        className="self-end sm:self-auto shrink-0 rounded-md border border-primary-800 px-2 py-1 text-[11px] font-semibold text-primary-800 hover:bg-[#F0FDF4]"
                      >
                        Ajustar
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <p className="text-xs font-semibold text-ink-700">
                          Horario del evento: {formatHora(solicitud.hora_inicio)} – {formatHora(solicitud.hora_fin)}
                          {' '}({formatDuracionHoras(horasEvento)})
                        </p>
                        <span className="inline-flex items-center rounded-full bg-[#F0FDF4] border border-primary-200 px-2 py-0.5 text-[11px] font-semibold text-primary-800">
                          {horarioCambiado && horarioValido
                            ? `${formatDuracionHoras(horasEvento)} → ${formatDuracionHoras(calcHours(horaInicio, horaFin))}`
                            : formatDuracionHoras(horarioValido ? calcHours(horaInicio, horaFin) : horasEvento)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[1, 2, 3, 4].map((h) => (
                          <button
                            key={h}
                            type="button"
                            onClick={() => aplicarDuracion(h)}
                            className="rounded-full border border-ink-200 bg-ink-50 px-2 py-1 text-[11px] font-semibold text-ink-700 hover:border-primary-700"
                          >
                            {h} h
                          </button>
                        ))}
                        {[
                          { label: '-30m', delta: -30 },
                          { label: '+30m', delta: 30 },
                          { label: '+1h', delta: 60 },
                        ].map((chip) => (
                          <button
                            key={chip.label}
                            type="button"
                            onClick={() => setHoraFin(sumarMinutos(horaFin, chip.delta))}
                            className="rounded-full border border-ink-200 bg-ink-50 px-2 py-1 text-[11px] font-semibold text-ink-700 hover:border-primary-700"
                          >
                            {chip.label}
                          </button>
                        ))}
                        {horarioCambiado && (
                          <button
                            type="button"
                            data-testid="btn-restaurar-horario"
                            onClick={restaurarHorario}
                            className="rounded-full border border-primary-800 px-2 py-1 text-[11px] font-semibold text-primary-800"
                          >
                            Restaurar
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                        <div className="min-w-0">
                          <label className="field-label">Inicio recreador</label>
                          <div data-testid="hora-inicio-asignacion" className="min-w-0 max-w-full">
                            <TimePicker value={horaInicio} onChange={setHoraInicio} hasError={!horarioValido && Boolean(horaInicio && horaFin)} />
                          </div>
                        </div>
                        <div className="min-w-0">
                          <label className="field-label">Fin recreador</label>
                          <div data-testid="hora-fin-asignacion" className="min-w-0 max-w-full">
                            <TimePicker value={horaFin} onChange={setHoraFin} hasError={!horarioValido && Boolean(horaInicio && horaFin)} />
                          </div>
                        </div>
                      </div>
                      {!horarioValido && (
                        <p className="text-xs text-red-700">La hora de fin debe ser mayor a la de inicio.</p>
                      )}
                      {horarioCambiado && horarioValido && (
                        <div>
                          <label className="field-label">Motivo del ajuste (opcional)</label>
                          <input
                            data-testid="motivo-cambio-horario"
                            type="text"
                            value={motivoHorario}
                            onChange={(e) => setMotivoHorario(e.target.value)}
                            placeholder="Montaje, desplazamiento…"
                            className="field-input text-sm"
                          />
                        </div>
                      )}
                    </>
                  )}
                </div>
                <div className="border border-blue-100 bg-blue-50 rounded-md p-3 space-y-2">
                  <p className="text-xs font-semibold text-blue-700 flex items-center gap-1.5">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                        d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                    Asignar recreadores <span className="text-red-500">*</span>
                    {selectedIds.length > 0 && (
                      <span className="ml-auto bg-blue-200 text-blue-800 text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                        {selectedIds.length} seleccionado{selectedIds.length !== 1 ? 's' : ''}
                      </span>
                    )}
                  </p>
                  {loadingRec ? (
                    <div className="flex items-center gap-2 text-xs text-blue-500 py-1">
                      <ComfenalcoLoader size="sm" />
                      Cargando recreadores...
                    </div>
                  ) : recreadores.length === 0 ? (
                    <p className="text-xs text-ink-500">No hay recreadores disponibles</p>
                  ) : (
                    <div className="space-y-1.5">
                      {recreadores.map((r) => {
                        const isChecked = selectedIds.includes(r.id)
                        const hActual = horasDe(r.id)
                        const hTotal  = validaciones[r.id]?.total ?? (hActual + horasNuevas)
                        const excRec  = validaciones[r.id]?.excede_limite ?? (hTotal > limiteHoras)
                        const pct     = Math.min((hActual / limiteHoras) * 100, 100)
                        const barCol  = excRec ? 'bg-red-400' : hActual >= limiteHoras * 0.8 ? 'bg-yellow-400' : 'bg-green-400'
                        const conflictoRec = conflictosDe(r.id).length > 0
                        return (
                          <button
                            key={r.id}
                            onClick={() => toggleRecreador(r.id)}
                            className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg border text-sm transition text-left
                              ${conflictoRec && isChecked
                                ? 'border-red-400 bg-red-50 text-red-700 font-semibold shadow-sm'
                                : isChecked
                                ? 'border-blue-400 bg-white text-blue-700 font-semibold shadow-sm'
                                : 'border-transparent bg-white/60 text-ink-700 hover:bg-white hover:border-ink-200'}`}
                          >
                            {/* Checkbox visual */}
                            <div className={`w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition
                              ${isChecked ? 'bg-blue-500 border-blue-500' : 'border-ink-300 bg-white'}`}>
                              {isChecked && (
                                <svg className="w-2.5 h-2.5 text-white" fill="currentColor" viewBox="0 0 20 20">
                                  <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" />
                                </svg>
                              )}
                            </div>
                            <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center shrink-0">
                              <span className="text-primary-700 text-xs font-bold">
                                {r.full_name?.charAt(0) || r.username.charAt(0).toUpperCase()}
                              </span>
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <p className="truncate leading-tight">{r.full_name || r.username}</p>
                                {conflictoRec && (
                                  <span className="shrink-0 text-[10px] font-bold bg-red-100 text-red-600 px-1.5 py-0.5 rounded-full">
                                    Ocupado
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <div className="flex-1 bg-ink-100 rounded-full h-1">
                                  <div className={`h-1 rounded-full ${barCol}`} style={{ width: `${pct}%` }} />
                                </div>
                                <p className={`text-[10px] shrink-0 ${excRec ? 'text-red-600 font-semibold' : 'text-ink-400'}`}>
                                  {fmt(hActual)}/{limiteHoras}h
                                </p>
                              </div>
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
                </>
              )}

              {/* Alerta de conflicto de horario */}
              {needsRecreador && hayConflicto && (
                <div className="border border-red-200 bg-red-50 rounded-md p-3 space-y-2">
                  <div className="flex items-start gap-2">
                    <svg className="w-4 h-4 text-red-500 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                        d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                    <div>
                      <p className="text-xs font-bold text-red-800">Conflicto de horario: no se puede programar</p>
                      <div className="mt-1 space-y-1">
                        {conflictos.map((c) => (
                          <p key={c.id} className="text-xs text-red-600">
                            <strong>{c.nombre}</strong> ya tiene una actividad en{' '}
                            <strong>{c.conflicto.empresa}</strong> de{' '}
                            {c.conflicto.hora_inicio} a {c.conflicto.hora_fin}h ese día.
                          </p>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Advertencia de exceso de horas */}
              {needsRecreador && selectedIds.length > 0 && hayExceso && (
                <div className="border border-orange-200 bg-orange-50 rounded-md p-3 space-y-3">
                  <div className="flex items-start gap-2">
                    <svg className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                        d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                    <div>
                      <p className="text-xs font-bold text-orange-800">Se superan las {limiteHoras} horas semanales</p>
                      <div className="mt-1 space-y-0.5">
                        {excedencias.filter((e) => e.excede).map((e) => (
                          <p key={e.id} className="text-xs text-orange-600">
                            <strong>{e.nombre}</strong>: {fmt(e.total)}h (+{fmt(e.total - limiteHoras)}h excedente)
                          </p>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-orange-800">
                      Clasifica el excedente de cada recreador: <span className="text-red-500">*</span>
                    </p>
                    {excedidos.map((e) => {
                      const c = clasificaciones[e.id] || { tipo: '', horas: '' }
                      const dif = c.horas === '' ? 0 : Number((Number(c.horas) - (e.exceso ?? 0)).toFixed(2))
                      return (
                        <div key={e.id} className="bg-white rounded-md border border-orange-200 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <p className="text-xs font-semibold text-ink-800">{e.nombre}</p>
                            <span className="text-[11px] text-orange-700">
                              excede {fmt(e.exceso ?? 0)}h (total {fmt(e.total)}h / {limiteHoras}h)
                            </span>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <label className="text-[11px] text-ink-500 shrink-0">Horas a clasificar</label>
                            <input
                              type="number" min="0.5" step="0.5"
                              value={c.horas}
                              onChange={(ev) => setClasificacion(e.id, 'horas', ev.target.value)}
                              className="field-input py-1.5 text-xs w-24"
                            />
                            <span className="text-[11px] text-ink-400">h</span>
                            {c.horas !== '' && dif !== 0 && (
                              <span className={`text-[11px] ${dif > 0 ? 'text-red-600 font-semibold' : 'text-ink-400'}`}>
                                {dif > 0
                                  ? `+${fmt(dif)}h por encima del exceso`
                                  : `${fmt(Math.abs(dif))}h menos que el exceso`}
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {TIPOS_HORA_EXTRA.map((t) => (
                              <button key={t.value} onClick={() => setClasificacion(e.id, 'tipo', t.value)}
                                title={t.desc}
                                className={`px-2 py-1.5 rounded-md border text-[11px] font-semibold transition
                                  ${c.tipo === t.value
                                    ? 'border-orange-400 bg-orange-50 text-orange-700 shadow-sm'
                                    : 'border-ink-200 bg-white text-ink-600 hover:border-orange-300'}`}>
                                {t.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between pt-1">
                <button type="button" onClick={() => { setPaso('destino'); setConfirming(false) }} className="btn-secondary">
                  Volver
                </button>
                <button type="button" onClick={handleContinue} disabled={!canProceed} className="btn-primary">
                  Continuar
                </button>
              </div>
              {necesitaMotivo && !motivo.trim() && (
                <p className="text-xs text-ink-500">Continuar está deshabilitado hasta que escribas el motivo de la devolución.</p>
              )}
              {hayConflicto && (
                <p className="text-xs text-red-600">Continuar está deshabilitado mientras exista un choque de horario.</p>
              )}
            </>
          ) : showCountWarning ? (
            /* ── Alerta: menos recreadores de los solicitados ── */
            <div className="space-y-4">
              <AlertBanner tone="warning" title="Cantidad incompleta">
                La solicitud requiere {solicitud.cantidad_recreadores} recreador{solicitud.cantidad_recreadores !== 1 ? 'es' : ''} y solo has asignado {selectedIds.length}. ¿Deseas continuar de todas formas?
              </AlertBanner>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                <button onClick={() => { setShowCountWarning(false); setConfirming(false) }} className="btn-secondary">
                  Volver
                </button>
                <button onClick={() => { setShowCountWarning(false); setConfirming(true) }}
                  className="btn bg-amber-600 text-white border border-amber-600 hover:bg-amber-700 hover:border-amber-700">
                  Sí, continuar
                </button>
              </div>
            </div>
          ) : (
            /* ── Confirmación final ── */
            <div className="space-y-4">
              <div className="text-center py-2">
                <div className="w-14 h-14 rounded-full bg-primary-50 flex items-center justify-center mx-auto mb-3">
                  <svg className="w-7 h-7 text-primary-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <h4 className="text-ink-800 font-bold text-base">
                  {selected === 'eliminado' ? '¿Cancelar solicitud?' : '¿Estás seguro?'}
                </h4>
                {needsRecreador && selectedRecreadores.length > 0 ? (
                  <p className="text-ink-500 text-sm mt-1 leading-relaxed">
                    Estás asignando una actividad de{' '}
                    <span className="font-black text-primary-600">{fmt(horasNuevas)}h</span>{' '}
                    a{' '}
                    <span className="font-black text-ink-800">{selectedRecreadores.length}</span>{' '}
                    recreador{selectedRecreadores.length !== 1 ? 'es' : ''}.
                  </p>
                ) : (
                  <p className="text-ink-500 text-sm mt-1">
                    Solicitud de <span className="font-semibold text-ink-700">{solicitud.empresa}</span>
                  </p>
                )}
                {(() => {
                  const suc = sucursalDe(solicitud)
                  const sede = nombreSucursal(solicitud)
                  const municipio = primerValor(solicitud.municipio, solicitud.ciudad, suc?.municipio, suc?.ciudad)
                  const direccion = primerValor(solicitud.direccion, solicitud.ubicacion, solicitud.lugar, suc?.direccion, suc?.ubicacion, suc?.lugar)
                  const contacto = primerValor(solicitud.persona_contacto, solicitud.contacto, suc?.persona_contacto, suc?.contacto)
                  const celular = primerValor(solicitud.celular, solicitud.telefono, solicitud.telefono_email, suc?.celular, suc?.telefono, suc?.telefono_email)
                  const semana = semanaDesde && semanaHasta ? formatSemanaRango(semanaDesde, semanaHasta) : ''
                  return (
                    <div className="mt-3 text-left rounded-md border border-[#E5E7EB] bg-[#F8FAFC] p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <FilaResumen label="Empresa" value={solicitud.empresa} />
                      <FilaResumen label="Sucursal / Sede" value={sede} />
                      <FilaResumen label="Tipo de actividad" value={solicitud.tipo_servicio} />
                      <FilaResumen
                        label="Fecha y horario"
                        value={[
                          formatFechaLarga(solicitud.fecha_evento),
                          `Evento ${formatHora(solicitud.hora_inicio)}${solicitud.hora_fin ? ` – ${formatHora(solicitud.hora_fin)}` : ''}`,
                          horarioCambiado ? `Recreador ${formatHora(horaInicio)} – ${formatHora(horaFin)}` : '',
                          horasNuevas ? `${fmt(horasNuevas)}h` : '',
                          semana ? `Semana ${semana}` : '',
                        ].filter(Boolean).join(' · ')}
                      />
                      <FilaResumen label="Municipio" value={municipio} />
                      <FilaResumen label="Dirección" value={direccion} />
                      <FilaResumen label="Contacto" value={contacto} />
                      <FilaResumen label="Celular" value={celular} />
                    </div>
                  )
                })()}
                <div className={`inline-flex items-center gap-2 mt-3 px-4 py-2 rounded-full border ${cfg.bg} ${cfg.text}`}>
                  <span className={`w-2.5 h-2.5 rounded-full ${cfg.color}`} />
                  <span className="font-bold text-sm">{cfg.label}</span>
                </div>

                {/* Recreadores en confirmación */}
                {needsRecreador && selectedRecreadores.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {selectedRecreadores.map((r) => {
                      const e = excedencias.find((x) => x.id === r.id)
                      return (
                        <div key={r.id} className="flex items-center gap-2 justify-center bg-blue-50 border border-blue-100 rounded-md px-4 py-2">
                          <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center shrink-0">
                            <span className="text-primary-700 text-xs font-bold">
                              {r.full_name?.charAt(0) || r.username.charAt(0).toUpperCase()}
                            </span>
                          </div>
                          <div className="text-left">
                            <p className="text-sm font-semibold text-blue-800">{r.full_name || r.username}</p>
                            <p className="text-xs text-blue-500">
                              {fmt(e?.total || 0)}h / {limiteHoras}h
                              {e?.excede && ` · +${fmt(e.total - limiteHoras)}h extra`}
                            </p>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {hayConflicto && (
                  <div className="mt-3 text-left border border-red-200 bg-red-50 rounded-md p-3 space-y-1">
                    <p className="text-xs font-bold text-red-800 flex items-center gap-1.5">
                      <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                          d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                      </svg>
                      No se puede programar: conflicto de horario
                    </p>
                    {conflictos.map((c) => (
                      <p key={c.id} className="text-xs text-red-600">
                        <strong>{c.nombre}</strong> ya está ocupado de {c.conflicto.hora_inicio} a {c.conflicto.hora_fin}h en <strong>{c.conflicto.empresa}</strong>.
                      </p>
                    ))}
                  </div>
                )}

                {hayExceso && clasificacionCompleta && (
                  <div className="mt-3 text-left border border-orange-200 bg-orange-50 rounded-md p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <svg className="w-4 h-4 text-orange-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                          d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                      </svg>
                      <p className="text-xs font-bold text-orange-800">Aviso de horas extras</p>
                    </div>
                    {excedidos.map(e => {
                      const c = clasificaciones[e.id] || {}
                      return (
                        <p key={e.id} className="text-xs text-orange-700 leading-relaxed">
                          <span className="font-bold">{e.nombre}</span> se pasará del total de horas{' '}
                          <span className="font-bold">({fmt(e.total)}h / {limiteHoras}h)</span>: se
                          registran{' '}
                          <span className="font-bold">{fmt(Number(c.horas) || 0)}h</span> como{' '}
                          <span className="font-bold">
                            {TIPOS_HORA_EXTRA.find(t => t.value === c.tipo)?.label || '—'}
                          </span>{' '}
                          en esa semana.
                        </p>
                      )
                    })}
                  </div>
                )}
              </div>

              {errorGuardado && (
                <div className="text-left border border-red-200 bg-red-50 rounded-md p-3" data-testid="estado-modal-error">
                  <p className="text-xs font-bold text-red-800">No se pudo guardar</p>
                  <p className="text-xs text-red-600 mt-1">{errorGuardado}</p>
                </div>
              )}

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setConfirming(false)
                    setShowCountWarning(false)
                    if (selected === 'eliminado') setSelected(null)
                  }}
                  disabled={loading}
                  className="btn-secondary"
                >
                  Volver
                </button>
                <button
                  onClick={handleConfirm}
                  disabled={loading || hayConflicto}
                  className={selected === 'eliminado' ? BTN_CANCEL : 'btn-primary'}
                  data-testid={selected === 'eliminado' ? 'btn-confirmar-cancelacion' : 'btn-confirmar-estado'}
                >
                  {loading
                    ? <><ComfenalcoLoader size="sm" tone="onPrimary" />Guardando...</>
                    : (selected === 'eliminado' ? 'Confirmar cancelación' : 'Sí, confirmar')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      )}
    </ModalOverlay>
  )
}
