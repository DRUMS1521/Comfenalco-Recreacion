import { useEffect, useState } from 'react'
import { formatHora } from '../utils/timeFormat'
import { textoJornadaOperativa } from '../utils/horarioAjustado'
import HistorialReprogramacion from '../comercial/HistorialReprogramacion'
import AbrirEnGoogleMaps from './AbrirEnGoogleMaps'
import ModalOverlay from './ui/ModalOverlay'
import TipoClienteBadge from './TipoClienteBadge'
import DeportesBadges from './DeportesBadges'
import EnlaceExternoBadge from './EnlaceExternoBadge'
import { esSolicitantePersona, nombreVisibleSolicitud } from '../utils/tipoCliente'
import api from '../services/api'
import { getErrorMessage } from '../utils/apiError'
import { BTN_CANCEL, BTN_REPROGRAMAR } from './ui/btnCancel'
import DesasignarRecreadorModal from './DesasignarRecreadorModal'
import { AvisoAlertaDetalle, BadgeFaltanRecreadores, BadgeSinRecreadorUrgente } from './AlertaRecreadorBadges'
import { puedeDesasignarRecreador, puedeVerAlertaSinRecreador } from '../utils/alertaRecreador'

const ESTADO_CONFIG = {
  pendiente:       { label: 'Pendiente',    cls: 'border-yellow-400 text-yellow-100' },
  programado:      { label: 'Programado',   cls: 'border-blue-400 text-blue-100' },
  'por corregir':  { label: 'Por Corregir', cls: 'border-orange-400 text-orange-100' },
  eliminado:       { label: 'Eliminado',    cls: 'border-red-400 text-red-100' },
  finalizado:      { label: 'Finalizado',   cls: 'border-primary-400 text-primary-100' },
  'en reprogramacion comercial': { label: 'En reprogramación comercial', cls: 'border-[#16A34A] text-white' },
  'reprogramacion por aprobar': { label: 'Reprogramación por aprobar', cls: 'border-blue-300 text-white' },
  'cancelacion por aprobar': { label: 'Cancelación por aprobar', cls: 'border-[#FECDD3] text-white' },
  cancelado: { label: 'Cancelada', cls: 'border-slate-300 text-white' },
  'devuelta por recreacion': { label: 'Por Corregir', cls: 'border-orange-400 text-orange-100' },
}

function Row({ label, value, full }) {
  if (!value) return null
  return (
    <div className={full ? 'sm:col-span-2' : ''}>
      <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-0.5">{label}</p>
      <p className="text-sm text-ink-800 font-medium break-words">{value}</p>
    </div>
  )
}

function Section({ title, children, action }) {
  return (
    <div>
      <h4 className="text-xs font-bold text-ink-400 uppercase tracking-wider mb-3 flex items-center gap-2">
        <span className="flex-1 border-t border-ink-100" />
        {title}
        {action && <span className="shrink-0">{action}</span>}
        <span className="flex-1 border-t border-ink-100" />
      </h4>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
        {children}
      </div>
    </div>
  )
}

function Avatar({ name, username, subtitle }) {
  const initial = name?.charAt(0) || username?.charAt(0)?.toUpperCase() || '?'
  return (
    <div className="flex items-center gap-3 sm:col-span-2">
      <div className="w-10 h-10 rounded-full bg-primary-800 flex items-center justify-center shrink-0">
        <span className="text-white font-bold text-base">{initial}</span>
      </div>
      <div>
        <p className="text-sm font-semibold text-ink-800">{name || username}</p>
        <p className="text-xs text-ink-400">{subtitle}</p>
      </div>
    </div>
  )
}

function calcDuration(inicio, fin) {
  if (!inicio || !fin) return null
  const [h1, m1] = inicio.split(':').map(Number)
  const [h2, m2] = fin.split(':').map(Number)
  const mins = (h2 * 60 + m2) - (h1 * 60 + m1)
  if (mins <= 0) return null
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h > 0 ? (m > 0 ? `${h}h ${m}min` : `${h}h`) : `${m}min`
}

function formatColombia(iso) {
  if (!iso) return '—'
  const fecha = new Date(iso)
  if (Number.isNaN(fecha.getTime())) return String(iso)
  return fecha.toLocaleString('es-CO', {
    timeZone: 'America/Bogota',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function SolicitudDetailModal({
  solicitud: sol,
  onClose,
  onCambiarEstado,
  onReprogramar,
  onSolicitarCancelacion,
  mostrarJornadaRecreador = false,
  user = null,
  onDesasignado = null,
}) {
  const estado = ESTADO_CONFIG[sol.estado] || { label: sol.estado, cls: 'bg-ink-100 text-ink-600 border-ink-200' }
  const [historial, setHistorial] = useState([])
  const [errorHistorial, setErrorHistorial] = useState(null)
  const [cargandoHistorial, setCargandoHistorial] = useState(true)
  const [desasignarTarget, setDesasignarTarget] = useState(null)
  const puedeDesasignar = Boolean(
    onDesasignado
    && puedeDesasignarRecreador(user)
    && sol.estado === 'programado'
    && (sol.recreadores_asignados?.length || 0) > 0,
  )

  useEffect(() => {
    let vivo = true
    setCargandoHistorial(true)
    setErrorHistorial(null)
    api.get(`/solicitudes/${sol.id}/historial`)
      .then(({ data }) => {
        if (!vivo) return
        const eventos = data?.historial || []
        setHistorial(
          puedeVerAlertaSinRecreador(user)
            ? eventos
            : eventos.filter((evento) => evento.accion !== 'recreador_desasignado'),
        )
      })
      .catch((err) => {
        if (vivo) {
          setHistorial([])
          setErrorHistorial(getErrorMessage(err, 'No se pudo cargar la línea de tiempo'))
        }
      })
      .finally(() => { if (vivo) setCargandoHistorial(false) })
    return () => { vivo = false }
  }, [sol.id, user])

  const formatDate = (dt) => {
    if (!dt) return '—'
    return new Date(dt).toLocaleString('es-CO', {
      day: '2-digit', month: 'long', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    })
  }

  return (
    <>
    <ModalOverlay onClose={onClose}>
      {({ requestClose }) => (
      <div className="bg-white rounded-md border border-[#E5E7EB] w-full max-w-lg max-h-[90dvh] flex flex-col overflow-hidden" data-testid="solicitud-detail-modal">
        {/* Header */}
        <div className="bg-[#0F172A] border-b-2 border-[#1A6B3A] px-5 py-4 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-white font-bold text-base truncate">{nombreVisibleSolicitud(sol)}</h2>
              <TipoClienteBadge tipo={sol.tipo_cliente} />
              <DeportesBadges solicitud={sol} />
              <EnlaceExternoBadge solicitud={sol} />
              <span className={`text-[10px] uppercase tracking-wide px-2 py-0.5 font-semibold border-l-2 ${estado.cls}`}>
                {estado.label}
              </span>
              <BadgeSinRecreadorUrgente sol={sol} user={user} />
              <BadgeFaltanRecreadores sol={sol} />
            </div>
            <p className="text-ink-300 text-xs mt-0.5">Solicitud #{sol.id}</p>
          </div>
          <button onClick={requestClose}
            className="text-ink-300 hover:text-white shrink-0 p-2 sm:p-1 -m-1 hover:bg-white/10 rounded-md transition-colors">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto overflow-x-hidden overscroll-contain flex-1 min-h-0 p-5 space-y-5">

          <AvisoAlertaDetalle sol={sol} user={user} />

          {sol.origen_publico && (
            <Section title="Origen del enlace">
              <Row label="Nombre" value={sol.solicitante_externo_nombre || sol.nombre_cliente} />
              <Row label="Área" value={sol.solicitante_externo_area || sol.empresa} />
            </Section>
          )}

          {esSolicitantePersona(sol) && !sol.origen_publico && (
            <Section title="Solicitante">
              <Row label="Nombre completo" value={sol.nombre_cliente || sol.empresa} />
              <Row label="Cédula" value={sol.cedula_cliente} />
            </Section>
          )}

          <Section title="Información del Evento">
            <Row label="Fecha del evento" value={sol.fecha_evento} />
            <Row label="Horario" value={sol.hora_inicio && sol.hora_fin
              ? `${formatHora(sol.hora_inicio)} – ${formatHora(sol.hora_fin)}${calcDuration(sol.hora_inicio, sol.hora_fin) ? ` (${calcDuration(sol.hora_inicio, sol.hora_fin)})` : ''}`
              : formatHora(sol.hora_inicio) || '—'} />
            {mostrarJornadaRecreador && textoJornadaOperativa(sol) && (
              <p className="sm:col-span-2 text-xs text-ink-500">{textoJornadaOperativa(sol)}</p>
            )}
            <Row label="Ciudad" value={sol.ciudad} />
            <Row label={sol.es_entre_areas ? 'Lugar / escenario' : 'Dirección'} value={sol.direccion} full />
            <div className="sm:col-span-2">
              <AbrirEnGoogleMaps
                latitud={sol.latitud}
                longitud={sol.longitud}
                direccion={sol.direccion}
                municipio={sol.ciudad}
              />
            </div>
          </Section>

          <Section title="Detalles del Servicio">
            <Row label="Tipo de servicio" value={sol.tipo_servicio} />
            <Row label="Tipo de público" value={sol.tipo_publico} />
            <Row label="Recreadores solicitados" value={`${sol.cantidad_recreadores}`} />
            <Row
              label={sol.es_entre_areas ? 'Asistentes aprox.' : 'Cantidad de personas'}
              value={sol.es_entre_areas
                ? (sol.asistentes_aprox || sol.cantidad_personas || '—')
                : `${sol.cantidad_personas}`}
            />
            {sol.observaciones && <Row label="Observaciones" value={sol.observaciones} full />}
          </Section>

          <Section title={sol.es_entre_areas ? 'Contacto en sitio' : 'Contacto'}>
            <Row label="Persona de contacto" value={sol.contacto} />
            <Row label="Teléfono / Email" value={sol.telefono_email} />
            {sol.telefono_email_2 && <Row label="Contacto adicional" value={sol.telefono_email_2} />}
          </Section>

          {/* Recreadores asignados */}
          {sol.recreadores_asignados?.length > 0 && (
            <Section
              title={sol.recreadores_asignados.length === 1 ? 'Recreador Asignado' : `Recreadores Asignados (${sol.recreadores_asignados.length})`}
              action={onCambiarEstado && sol.estado === 'programado' && (
                <button
                  onClick={() => { onClose(); onCambiarEstado(sol) }}
                  className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-primary-800 hover:text-white hover:bg-primary-800 border border-primary-800 px-2 py-0.5 rounded-md transition-colors"
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M15.232 5.232l3.536 3.536M9 11l6-6 3 3-6 6H9v-3z" />
                  </svg>
                  Editar
                </button>
              )}
            >
              <div className="sm:col-span-2 flex flex-col gap-2">
                {sol.recreadores_asignados.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-[#BBF7D0] bg-[#ECFDF5] px-2.5 py-1.5"
                  >
                    <span className="text-[12px] font-semibold text-[#166534]">
                      {r.full_name || r.username}
                    </span>
                    {puedeDesasignar && (
                      <button
                        type="button"
                        data-testid={`btn-desasignar-${r.id}`}
                        onClick={() => setDesasignarTarget(r)}
                        className="shrink-0 rounded-md border border-[#DC2626] bg-white px-2 py-1 text-[10px] font-extrabold uppercase tracking-wide text-[#B91C1C] hover:bg-[#FEF2F2]"
                      >
                        Desasignar
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </Section>
          )}

          {/* Exceso de horas clasificado al programar (por recreador, tipo y cantidad) */}
          {sol.horas_extra_clasificadas?.length > 0 && (
            <Section title="Horas extra clasificadas">
              {sol.horas_extra_clasificadas.map((h, i) => {
                const rec = sol.recreadores_asignados?.find((r) => r.id === h.recreador_id)
                const tipo = { diurnas: 'Diurnas', dominicales: 'Dominicales', festivas: 'Festivas' }[h.tipo] || h.tipo
                return (
                  <div key={`${h.recreador_id}-${h.tipo}-${i}`}
                    className="sm:col-span-2 flex items-center justify-between gap-3 bg-orange-50 border-l-2 border-orange-400 px-3 py-2">
                    <span className="text-sm text-ink-800">
                      {rec?.full_name || rec?.username || `#${h.recreador_id}`}
                    </span>
                    <span className="text-xs font-semibold text-orange-800">{h.horas}h · {tipo}</span>
                  </div>
                )
              })}
            </Section>
          )}

          {(sol.motivo_devolucion || sol.motivo_congelacion) && (sol.estado === 'por corregir' || sol.estado === 'devuelta por recreacion') && (
            <div className="border-l-2 border-orange-500 bg-orange-50 px-3 py-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-orange-700">Motivo de la corrección</p>
              <p className="text-sm text-ink-800 mt-0.5">{sol.motivo_devolucion || sol.motivo_congelacion}</p>
            </div>
          )}

          {sol.reprogramaciones?.length > 0 && (
            <HistorialReprogramacion items={sol.reprogramaciones} />
          )}

          {/* Origen del registro: la migración del cronograma trajo tareas internas */}
          {sol.categoria_origen && sol.categoria_origen !== 'real' && (
            <p className="text-[11px] text-ink-400 text-center">
              Origen: <span className="font-semibold">{sol.categoria_origen}</span>
              {sol.categoria_origen_motivo ? ` · ${sol.categoria_origen_motivo}` : ''}
              {sol.categoria_revisada ? ' · revisada' : ''}
            </p>
          )}

          <Section title="Línea de tiempo del flujo">
            <div className="sm:col-span-2" data-testid="solicitud-timeline">
              {cargandoHistorial && (
                <p className="text-xs text-ink-400">Cargando trazabilidad…</p>
              )}
              {errorHistorial && (
                <p className="text-xs text-[#B91C1C]">{errorHistorial}</p>
              )}
              {!cargandoHistorial && !errorHistorial && historial.length === 0 && (
                <p className="text-xs text-ink-400">Aún no hay eventos registrados.</p>
              )}
              {!cargandoHistorial && historial.length > 0 && (
                <ol className="relative border-l-2 border-[#BBF7D0] ml-2 space-y-4">
                  {historial.map((evento) => (
                    <li key={evento.id || `${evento.accion}-${evento.created_at}`} className="ml-4">
                      <span className="absolute -left-[7px] mt-1.5 h-3 w-3 rounded-full bg-[#16A34A] border-2 border-white" />
                      <p className="text-sm font-bold text-[#0F172A]">{evento.accion_etiqueta || evento.accion}</p>
                      <p className="text-[11px] text-[#64748B] mt-0.5">
                        {formatColombia(evento.created_at)}
                        {evento.usuario_nombre ? ` · ${evento.usuario_nombre}` : ''}
                        {evento.usuario_rol ? ` · ${evento.usuario_rol}` : ''}
                      </p>
                      {evento.resumen && <p className="text-xs text-[#334155] mt-1">{evento.resumen}</p>}
                      {evento.motivo && (
                        <p className="text-xs text-[#9A3412] mt-1">Motivo: {evento.motivo}</p>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </Section>

          <Section title="Creado por">
            <Avatar
              name={sol.user_full_name}
              username={sol.user_username}
              subtitle={sol.user_empresa || `@${sol.user_username}`}
            />
            {sol.user_email && <Row label="Email" value={sol.user_email} full />}
            <Row label="Fecha y hora de solicitud" value={formatDate(sol.created_at)} full />
          </Section>
        </div>

        {/* Footer */}
        <div className="shrink-0 px-5 py-3 border-t border-[#E5E7EB] bg-[#F8FAFC]">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <button type="button" onClick={requestClose} className="btn-secondary">
              Cerrar
            </button>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              {onReprogramar && (
                <button
                  type="button"
                  data-testid="detalle-reprogramar"
                  onClick={() => { onClose(); onReprogramar(sol) }}
                  className={BTN_REPROGRAMAR}
                >
                  Reprogramar
                </button>
              )}
              {onSolicitarCancelacion && (
                <button
                  type="button"
                  data-testid="detalle-cancelar"
                  onClick={() => { onClose(); onSolicitarCancelacion(sol) }}
                  className={BTN_CANCEL}
                >
                  Solicitar cancelación
                </button>
              )}
              {onCambiarEstado && (
                <button onClick={() => { onClose(); onCambiarEstado(sol) }} className="btn-primary">
                  Cambiar Estado
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      )}
    </ModalOverlay>
    {desasignarTarget && (
      <DesasignarRecreadorModal
        solicitud={sol}
        recreador={desasignarTarget}
        onClose={() => setDesasignarTarget(null)}
        onSuccess={(actualizada) => {
          setDesasignarTarget(null)
          onDesasignado?.(actualizada)
        }}
      />
    )}
    </>
  )
}
