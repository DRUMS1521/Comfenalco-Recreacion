import { useState } from 'react'
import { formatHora } from '../utils/timeFormat'
import {
  etiquetaCambioFecha,
  formatFechaLarga,
  nombresRecreadores,
} from './fechas'

function Pill({ children, tono = 'verde' }) {
  const cls = tono === 'ambar'
    ? 'bg-amber-100 text-amber-900 border-amber-300'
    : tono === 'azul'
      ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
      : 'bg-primary-100 text-primary-800 border-primary-300'
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border ${cls}`}>
      {children}
    </span>
  )
}

function Fila({ icono, children, tono = 'ink' }) {
  const color = tono === 'verde' ? 'text-primary-700' : 'text-ink-500'
  return (
    <div className="flex items-start gap-2 text-sm">
      <span className={`mt-0.5 shrink-0 ${color}`}>{icono}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

const IconoCal = (
  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
  </svg>
)
const IconoReloj = (
  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
)
const IconoServicio = (
  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
)
const IconoPersona = (
  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
  </svg>
)

export function ComparativaAntesAhora({ item, mostrarRecreadorAhora = true }) {
  if (!item) return null
  const nombres = nombresRecreadores(item.recreadores_anteriores)
  const cambioFecha = item.fecha_evento_anterior !== item.fecha_evento_nueva
  const cambioHora = item.hora_inicio_anterior !== item.hora_inicio_nueva
    || item.hora_fin_anterior !== item.hora_fin_nueva
  const cambioServicio = item.tipo_servicio_anterior !== item.tipo_servicio_nueva
  const pillFecha = etiquetaCambioFecha(item.fecha_evento_anterior, item.fecha_evento_nueva)

  return (
    <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-2 sm:gap-3 items-stretch">
      <div className="rounded-md border border-[#e5e5e0] bg-[#f7f7f6] p-3 space-y-2">
        <p className="text-[10px] font-bold uppercase tracking-wider text-accent-800">Antes</p>
        <Fila icono={IconoCal}>
          <p className="font-semibold text-ink-800">{formatFechaLarga(item.fecha_evento_anterior)}</p>
        </Fila>
        <Fila icono={IconoReloj}>
          <p className="text-ink-700">{formatHora(item.hora_inicio_anterior)} – {formatHora(item.hora_fin_anterior)}</p>
        </Fila>
        <Fila icono={IconoServicio}>
          <p className="text-ink-700">{item.tipo_servicio_anterior || '—'}</p>
        </Fila>
        <Fila icono={IconoPersona}>
          {nombres.length ? (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-white border border-ink-200 text-xs text-ink-700">
              {nombres.join(', ')}
            </span>
          ) : (
            <span className="text-xs text-ink-500">Sin recreador previo</span>
          )}
        </Fila>
      </div>

      <div className="flex sm:flex-col items-center justify-center">
        <span className="sm:hidden w-8 h-8 rounded-full bg-primary-600 text-white flex items-center justify-center font-bold">↓</span>
        <span className="hidden sm:flex w-9 h-9 rounded-full bg-primary-600 text-white items-center justify-center font-bold shadow-sm">→</span>
      </div>

      <div className="rounded-md border border-primary-500 bg-[#f0faf4] p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] font-bold uppercase tracking-wider text-primary-800">Ahora</p>
          <span className="text-[10px] font-bold uppercase tracking-wide bg-primary-600 text-white px-2 py-0.5 rounded-full">
            Propuesta nueva
          </span>
        </div>
        <Fila icono={IconoCal} tono="verde">
          <div className="flex items-center gap-1.5 flex-wrap">
            <p className="font-semibold text-ink-900">{formatFechaLarga(item.fecha_evento_nueva)}</p>
            {cambioFecha && pillFecha && <Pill tono={pillFecha.tono}>{pillFecha.texto}</Pill>}
          </div>
        </Fila>
        <Fila icono={IconoReloj} tono="verde">
          <div className="flex items-center gap-1.5 flex-wrap">
            <p className="text-ink-800">{formatHora(item.hora_inicio_nueva)} – {formatHora(item.hora_fin_nueva)}</p>
            {cambioHora && <Pill tono="azul">Nuevo horario</Pill>}
          </div>
        </Fila>
        <Fila icono={IconoServicio} tono="verde">
          <div className="flex items-center gap-1.5 flex-wrap">
            <p className="text-ink-800">{item.tipo_servicio_nueva || '—'}</p>
            {cambioServicio && <Pill>Otro servicio</Pill>}
          </div>
        </Fila>
        {mostrarRecreadorAhora && (
          <Fila icono={IconoPersona} tono="verde">
            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-xs font-semibold text-amber-900">
              Sin recreador — requiere reasignación
            </span>
          </Fila>
        )}
      </div>
    </div>
  )
}

export default function HistorialReprogramacion({ items, compact = false }) {
  const lista = items || []
  const [abierto, setAbierto] = useState(false)
  if (!lista.length) return null
  const ultima = lista[lista.length - 1]
  const previas = lista.slice(0, -1)

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-500">
        Comparativa Antes → Ahora
      </p>
      {ultima.motivo && (
        <div className="rounded-md bg-[#fbf7ee] border-l-4 border-accent-500 px-3 py-2">
          <p className="text-xs text-ink-800">{ultima.motivo}</p>
        </div>
      )}
      <ComparativaAntesAhora item={ultima} mostrarRecreadorAhora={false} />
      {previas.length > 0 && (
        <div>
          <button
            type="button"
            className="text-xs font-semibold text-primary-800 hover:underline"
            onClick={() => setAbierto((v) => !v)}
          >
            {abierto ? 'Ocultar historial anterior' : `Ver historial anterior (${previas.length})`}
          </button>
          {abierto && (
            <div className="mt-2 space-y-3">
              {previas.map((h) => (
                <div key={h.id} className="rounded-md border border-ink-100 p-3 space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-ink-500">Versión {h.version}</p>
                  {h.motivo && <p className="text-xs text-ink-600">{h.motivo}</p>}
                  <ComparativaAntesAhora item={h} mostrarRecreadorAhora={false} />
                  {h.motivo_rechazo && (
                    <p className="text-xs text-ink-800">Rechazo: {h.motivo_rechazo}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
