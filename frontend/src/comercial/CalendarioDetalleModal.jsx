import { formatHora } from '../utils/timeFormat'
import { ESTADOS, etiquetaEstado } from './constants'
import { formatFechaLarga } from './fechas'
import ModalOverlay from '../components/ui/ModalOverlay'
import AbrirEnGoogleMaps from '../components/AbrirEnGoogleMaps'

function DatoClave({ label, value }) {
  return (
    <div className="rounded-md border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-3 min-w-0">
      <p className="text-[10px] font-bold uppercase tracking-wider text-[#1A6B3A]">{label}</p>
      <p className="mt-1 text-sm font-semibold text-[#0F172A] break-words">{value || '—'}</p>
    </div>
  )
}

function Dato({ label, value, full }) {
  if (value === null || value === undefined || value === '') return null
  return (
    <div className={full ? 'sm:col-span-2' : ''}>
      <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-400">{label}</p>
      <p className="text-sm text-[#111827] font-medium break-words mt-0.5">{value}</p>
    </div>
  )
}

export function nombresRecreadoresEvento(evento) {
  if (!evento) return ''
  if (evento.recreador) return evento.recreador
  const lista = evento.recreadores_asignados || []
  const nombres = lista
    .map((r) => r.full_name || r.username)
    .filter(Boolean)
  if (nombres.length) return nombres.join(', ')
  return evento.recreador_full_name || evento.recreador_username || ''
}

export function nombrePromotorEvento(evento) {
  if (!evento) return ''
  return evento.promotor || evento.promotor_nombre || evento.user_full_name || evento.user_username || ''
}

export default function CalendarioDetalleModal({ evento, onClose }) {
  if (!evento) return null
  const estadoKey = evento.interno ? 'interno' : evento.estado
  const estadoCfg = ESTADOS[estadoKey] || ESTADOS.pendiente
  const recreador = nombresRecreadoresEvento(evento)
  const promotor = nombrePromotorEvento(evento)
  const horario = evento.hora_inicio
    ? `${formatHora(evento.hora_inicio)}${evento.hora_fin ? ` – ${formatHora(evento.hora_fin)}` : ''}`
    : '—'

  return (
    <ModalOverlay onClose={onClose} labelledBy="calendario-detalle-titulo">
      {({ requestClose }) => (
        <div className="bg-white rounded-md border border-[#E5E7EB] w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
          <div className="bg-[#0F172A] border-b-2 border-[#16A34A] px-4 sm:px-5 py-4 flex items-start justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wider text-[#86EFAC] font-semibold">Solicitud programada</p>
              <h2 id="calendario-detalle-titulo" className="text-white font-bold text-base break-words">
                {evento.empresa || 'Sin empresa'}
              </h2>
              <p className="text-ink-300 text-xs mt-0.5">
                {evento.tipo_servicio || 'Actividad'} · #{evento.id}
              </p>
            </div>
            <button
              type="button"
              onClick={requestClose}
              aria-label="Cerrar detalle"
              className="text-ink-300 hover:text-white shrink-0 p-2 -m-1 hover:bg-white/10 rounded-md transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="overflow-y-auto flex-1 p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <DatoClave label="Recreador programado" value={recreador || 'Sin recreador asignado'} />
              <DatoClave label="Dirección" value={evento.direccion} />
              <DatoClave label="Promotor" value={promotor} />
              <DatoClave label="Nombre de la empresa" value={evento.empresa} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
              <Dato label="Actividad" value={evento.tipo_servicio} />
              <Dato label="Estado" value={evento.interno ? 'Interno' : etiquetaEstado(evento.estado, evento.estado_visible)} />
              <Dato label="Fecha" value={formatFechaLarga(evento.fecha_evento)} />
              <Dato label="Horario" value={horario} />
              <Dato label="Asistentes / PAX" value={evento.cantidad_personas != null ? `${evento.cantidad_personas}` : null} />
              <Dato label="Ciudad / sede" value={evento.ciudad} />
              <Dato label="Tipo de público" value={evento.tipo_publico} />
              <Dato label="Contacto" value={evento.contacto} />
              {evento.observaciones && <Dato label="Observaciones" value={evento.observaciones} full />}
            </div>

            {(evento.direccion || evento.latitud) && (
              <AbrirEnGoogleMaps
                latitud={evento.latitud}
                longitud={evento.longitud}
                direccion={evento.direccion}
                municipio={evento.ciudad}
              />
            )}

            <span className={`badge-corp ${estadoCfg.cls || ''}`}>
              {evento.interno ? 'Interno' : (estadoCfg.label || evento.estado)}
            </span>
          </div>

          <div className="shrink-0 px-4 sm:px-5 py-4 border-t border-[#E5E7EB]">
            <button type="button" onClick={requestClose} className="btn-secondary w-full">
              Cerrar
            </button>
          </div>
        </div>
      )}
    </ModalOverlay>
  )
}
