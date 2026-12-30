import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import api from '../services/api'
import { formatHora } from '../utils/timeFormat'
import { getErrorMessage } from '../utils/apiError'
import { esSolicitantePersona, nombreVisibleSolicitud } from '../utils/tipoCliente'
import TipoClienteBadge from '../components/TipoClienteBadge'
import DeportesBadges from '../components/DeportesBadges'
import ModalOverlay from '../components/ui/ModalOverlay'
import { EstadoBadge } from './ui'
import { ComparativaAntesAhora } from './HistorialReprogramacion'
import { formatFechaLarga } from './fechas'

function calcDuration(inicio, fin) {
  if (!inicio || !fin) return null
  const [h1, m1] = String(inicio).split(':').map(Number)
  const [h2, m2] = String(fin).split(':').map(Number)
  if ([h1, m1, h2, m2].some((n) => Number.isNaN(n))) return null
  const mins = (h2 * 60 + m2) - (h1 * 60 + m1)
  if (mins <= 0) return null
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h > 0 ? (m > 0 ? `${h}h ${m}min` : `${h}h`) : `${m}min`
}

function extraerNit(empresa) {
  const texto = String(empresa || '')
  const match = texto.match(/nit\s*[:.\s-]*([\d.\-]+)/i)
  return match ? match[1].replace(/[.\-\s]+$/g, '') : null
}

function Dato({ label, children, full }) {
  const vacio = children == null || children === ''
  return (
    <div className={`min-w-0 ${full ? 'sm:col-span-2' : ''}`}>
      <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">{label}</p>
      <div className="mt-1 text-sm font-medium text-[#111827] break-words">
        {vacio ? '—' : children}
      </div>
    </div>
  )
}

function Bloque({ title, children }) {
  return (
    <section className="rounded-md border border-[#E5E7EB] bg-white p-3 sm:p-4">
      <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] mb-3">{title}</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3">
        {children}
      </div>
    </section>
  )
}

function ultimaReprogramacion(sol) {
  const items = sol?.reprogramaciones || []
  return items.length ? items[items.length - 1] : null
}

function nitDeCatalogo(sol, empresas) {
  const lista = empresas || []
  if (sol?.empresa_id) {
    const porId = lista.find((e) => Number(e.id) === Number(sol.empresa_id))
    if (porId?.nit) return porId.nit
  }
  const nombre = String(sol?.empresa || '').trim().toLowerCase()
  if (!nombre) return null
  const porNombre = lista.find((e) => String(e.nombre || '').trim().toLowerCase() === nombre)
  return porNombre?.nit || null
}

export default function RevisarSolicitudModal({
  solicitud,
  modo,
  empresas,
  onClose,
  onAprobar,
  onDevolver,
}) {
  const [detalle, setDetalle] = useState(solicitud)
  const [paso, setPaso] = useState(1)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const flujo = modo || (solicitud?.estado === 'en reprogramacion comercial' ? 'reprogramacion' : 'validacion')
  const esReprog = flujo === 'reprogramacion'

  useEffect(() => {
    setDetalle(solicitud)
    setPaso(1)
    setError('')
    setSubmitting(false)
  }, [solicitud])

  useEffect(() => {
    if (!solicitud?.id) return undefined
    let vigente = true
    api.get(`/solicitudes/${solicitud.id}`)
      .then(({ data }) => {
        if (!vigente || !data) return
        setDetalle((actual) => ({ ...solicitud, ...actual, ...data }))
      })
      .catch(() => {
        // El listado ya trae los datos base; el modal sigue usable.
      })
    return () => { vigente = false }
  }, [solicitud])

  const sol = detalle || solicitud || {}
  const reprog = useMemo(() => ultimaReprogramacion(sol), [sol])
  const nombre = nombreVisibleSolicitud(sol) || sol.empresa || 'Solicitud'
  const nit = extraerNit(sol.empresa) || nitDeCatalogo(sol, empresas)
  const documento = esSolicitantePersona(sol) ? (sol.cedula_cliente || nit) : nit
  const horario = sol.hora_inicio && sol.hora_fin
    ? `${formatHora(sol.hora_inicio)} – ${formatHora(sol.hora_fin)}`
    : (formatHora(sol.hora_inicio) || '—')
  const duracion = calcDuration(sol.hora_inicio, sol.hora_fin)
  const promotor = sol.promotor_nombre || sol.user_full_name || sol.user_username
  const motivoReprog = reprog?.motivo || sol.motivo_reprogramacion

  const confirmar = async () => {
    if (submitting) return
    setSubmitting(true)
    setError('')
    try {
      await onAprobar(sol.id)
      onClose()
    } catch (e) {
      setError(getErrorMessage(e, esReprog
        ? 'No se pudo aprobar la reprogramación'
        : 'No se pudo confirmar'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <ModalOverlay
      onClose={onClose}
      isSubmitting={submitting}
      labelledBy="revisar-solicitud-titulo"
      className="items-end sm:items-center p-0 sm:p-4"
    >
      {({ requestClose }) => (
        <div
          className="modal-panel bg-white border border-[#E5E7EB] w-full sm:max-w-2xl max-h-[100dvh] sm:max-h-[90dvh] flex flex-col overflow-hidden shadow-xl rounded-t-xl sm:rounded-md"
          data-testid="revisar-solicitud-modal"
          data-paso={paso}
          data-modo={flujo}
        >
          <div className="bg-[#0F172A] border-b-2 border-[#1A6B3A] px-4 sm:px-5 py-4 flex items-start justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#86EFAC]">
                  Solicitud #{sol.id}
                </p>
                <EstadoBadge estado={sol.estado} visible={sol.estado_visible} />
                <TipoClienteBadge tipo={sol.tipo_cliente} />
                <DeportesBadges solicitud={sol} />
              </div>
              <h2 id="revisar-solicitud-titulo" className="text-white font-bold text-base sm:text-lg mt-1.5 truncate">
                {nombre}
              </h2>
              <p className="text-slate-300 text-xs mt-0.5 truncate">{sol.tipo_servicio || '—'}</p>
            </div>
            <button
              type="button"
              onClick={requestClose}
              disabled={submitting}
              className="text-slate-300 hover:text-white shrink-0 p-2 sm:p-1 -m-1 hover:bg-white/10 rounded-md transition-colors disabled:opacity-50"
              aria-label="Cerrar"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-4 sm:px-5 py-4 space-y-3 bg-white">
            {esReprog && (
              <section
                className="rounded-md border border-[#FDE68A] border-l-4 border-l-[#D97706] bg-[#FFFBEB] p-3 sm:p-4 space-y-3"
                data-testid="revisar-comparativa-reprogramacion"
              >
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#78350F]">
                  Programación anterior vs. nueva fecha/hora propuesta
                </p>
                {motivoReprog && (
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#92400E]">Motivo de la reprogramación</p>
                    <p className="mt-1 text-sm text-[#78350F]">{motivoReprog}</p>
                  </div>
                )}
                {reprog ? (
                  <ComparativaAntesAhora item={reprog} mostrarRecreadorAhora={false} />
                ) : (
                  <p className="text-sm text-[#92400E]">Cargando la comparativa de la reprogramación…</p>
                )}
              </section>
            )}

            <Bloque title={sol.es_entre_areas ? 'Entre áreas' : (esSolicitantePersona(sol) ? 'Solicitante' : 'Empresa')}>
              <Dato label={sol.es_entre_areas ? 'Solicitud' : (esSolicitantePersona(sol) ? 'Nombre completo' : 'Empresa')}>{nombre}</Dato>
              {!sol.es_entre_areas && (
                <Dato label={esSolicitantePersona(sol) ? 'Cédula / documento' : 'NIT / documento'}>
                  {documento || sol.cedula_cliente}
                </Dato>
              )}
              <Dato label="Tipo de cliente">
                {sol.es_entre_areas ? 'Entre áreas (Comfenalco)'
                  : sol.tipo_cliente === 'afiliado' ? 'Afiliado'
                    : sol.tipo_cliente === 'particular' ? 'Particular'
                      : 'Empresarial'}
              </Dato>
              {!sol.es_entre_areas && <Dato label="Promotor">{promotor}</Dato>}
              {sol.area_solicitante && <Dato label="Área solicitante">{sol.area_solicitante}</Dato>}
            </Bloque>

            <Bloque title="Información del evento">
              <Dato label="Fecha del evento">{formatFechaLarga(sol.fecha_evento)}</Dato>
              <Dato label="Hora inicio">{formatHora(sol.hora_inicio)}</Dato>
              <Dato label="Hora fin / duración">
                {sol.hora_fin ? `${formatHora(sol.hora_fin)}${duracion ? ` · ${duracion}` : ''}` : '—'}
              </Dato>
              <Dato label="Horario">{horario}{duracion ? ` (${duracion})` : ''}</Dato>
              <Dato label="Ciudad / municipio">{sol.ciudad}</Dato>
              <Dato label={sol.es_entre_areas ? 'Lugar / escenario' : 'Dirección / lugar'} full>{sol.direccion}</Dato>
            </Bloque>

            <Bloque title="Detalles del servicio">
              <Dato label="Tipo de servicio / actividad">{sol.tipo_servicio}</Dato>
              <Dato label="Tipo de público">{sol.tipo_publico}</Dato>
              <Dato label={sol.es_entre_areas ? 'Asistentes aprox.' : 'Público / asistentes'}>
                {sol.es_entre_areas
                  ? (sol.asistentes_aprox || sol.cantidad_personas || '—')
                  : ([sol.tipo_publico, sol.cantidad_personas ? `${sol.cantidad_personas} personas` : null]
                    .filter(Boolean)
                    .join(' · ') || null)}
              </Dato>
              <Dato label="Recreadores solicitados">{sol.cantidad_recreadores}</Dato>
              <Dato label="Observaciones / comentarios" full>{sol.observaciones}</Dato>
            </Bloque>

            <Bloque title={sol.es_entre_areas ? 'Contacto en sitio' : 'Contacto'}>
              <Dato label="Nombre">{sol.contacto}</Dato>
              <Dato label="Teléfono / correo">{sol.telefono_email}</Dato>
              {sol.telefono_email_2 && <Dato label="Contacto adicional" full>{sol.telefono_email_2}</Dato>}
            </Bloque>

            {sol.motivo_devolucion && (
              <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#B91C1C]">Motivo de devolución</p>
                <p className="mt-1 text-sm text-[#7F1D1D]">{sol.motivo_devolucion}</p>
              </div>
            )}

            {error && (
              <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5" role="alert" data-testid="revisar-error">
                <p className="text-sm text-[#B91C1C]">{error}</p>
              </div>
            )}
          </div>

          {paso === 1 ? (
            <div className="shrink-0 px-4 sm:px-5 py-3 border-t border-[#E5E7EB] bg-[#F8FAFC]" data-testid="revisar-pie-paso1">
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={requestClose}
                  className="inline-flex items-center justify-center px-3 py-2 rounded-md border border-[#E5E7EB] bg-white text-[#334155] hover:border-[#1A6B3A] hover:text-[#1A6B3A] text-sm font-semibold"
                >
                  Cerrar
                </button>
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    data-testid="revisar-devolver"
                    onClick={() => onDevolver(sol, esReprog ? 'reprogramacion' : 'validacion')}
                    className="inline-flex items-center justify-center px-3 py-2 rounded-md border border-[#FECACA] bg-white text-[#B91C1C] hover:bg-[#FEF2F2] text-sm font-semibold"
                  >
                    Devolver
                  </button>
                  <button
                    type="button"
                    data-testid="revisar-aprobar"
                    onClick={() => { setError(''); setPaso(2) }}
                    className="inline-flex items-center justify-center px-3 py-2 rounded-md bg-[#1A6B3A] text-white hover:bg-[#14532D] text-sm font-semibold"
                  >
                    {esReprog ? 'Aprobar reprogramación' : 'Aprobar solicitud'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div
              className="shrink-0 px-4 sm:px-5 py-3 border-t border-[#86EFAC] bg-[#ECFDF5]"
              data-testid="revisar-pie-paso2"
            >
              <div className="flex items-start gap-2 mb-3">
                <CheckCircle2 className="w-5 h-5 text-[#1A6B3A] shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-sm font-semibold text-[#14532D]">
                  {esReprog
                    ? '¿Confirmas aprobar esta reprogramación y enviarla a Recreación?'
                    : '¿Confirmas aprobar esta solicitud y enviarla a Recreación?'}
                </p>
              </div>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  data-testid="revisar-volver"
                  disabled={submitting}
                  onClick={() => { setError(''); setPaso(1) }}
                  className="inline-flex items-center justify-center px-3 py-2 rounded-md border border-[#E5E7EB] bg-white text-[#334155] hover:border-[#1A6B3A] hover:text-[#1A6B3A] text-sm font-semibold disabled:opacity-50"
                >
                  Volver
                </button>
                <button
                  type="button"
                  data-testid="revisar-confirmar"
                  disabled={submitting}
                  onClick={confirmar}
                  className="inline-flex items-center justify-center px-3 py-2 rounded-md bg-[#1A6B3A] text-white hover:bg-[#14532D] text-sm font-semibold disabled:opacity-60"
                >
                  {submitting ? 'Confirmando…' : 'Sí, confirmar aprobación'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </ModalOverlay>
  )
}
