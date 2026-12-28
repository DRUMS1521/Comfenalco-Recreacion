import { useState } from 'react'
import { formatHora } from '../utils/timeFormat'
import {
  etiquetaCambioFecha,
  formatFechaLarga,
  formatPedidoEn,
  nombresRecreadores,
} from './fechas'
import ModalOverlay from '../components/ui/ModalOverlay'

function Chip({ children, tono = 'verde' }) {
  const cls = {
    verde: 'bg-emerald-600 text-white',
    ambar: 'bg-amber-500 text-white',
    azul: 'bg-blue-600 text-white',
    naranja: 'bg-orange-500 text-white',
  }[tono] || 'bg-emerald-600 text-white'
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${cls}`}>
      {children}
    </span>
  )
}

function Icono({ d }) {
  return (
    <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={d} />
    </svg>
  )
}

const ICONOS = {
  cal: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z',
  reloj: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  servicio: 'M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  persona: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z',
}

function FilaAntes({ icono, children, tachado }) {
  return (
    <div className="flex items-start gap-2 text-sm text-slate-500">
      <span className="mt-0.5 text-slate-400"><Icono d={icono} /></span>
      <div className={`min-w-0 ${tachado ? 'line-through decoration-slate-400' : ''}`}>{children}</div>
    </div>
  )
}

function FilaAhora({ icono, children }) {
  return (
    <div className="flex items-start gap-2 text-sm text-slate-800">
      <span className="mt-0.5 text-[#1a6b3a]"><Icono d={icono} /></span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

function Comparativa3B({ item }) {
  if (!item) return null
  const nombres = nombresRecreadores(item.recreadores_anteriores)
  const cambioFecha = item.fecha_evento_anterior !== item.fecha_evento_nueva
  const cambioHora = item.hora_inicio_anterior !== item.hora_inicio_nueva
    || item.hora_fin_anterior !== item.hora_fin_nueva
  const cambioServicio = item.tipo_servicio_anterior !== item.tipo_servicio_nueva
  const pillFecha = etiquetaCambioFecha(item.fecha_evento_anterior, item.fecha_evento_nueva)

  return (
    <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-stretch">
      <div className="rounded-md bg-[#F8FAFC] border border-[#E5E7EB] p-3 space-y-2.5">
        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Antes</p>
        <FilaAntes icono={ICONOS.cal} tachado={cambioFecha}>
          {formatFechaLarga(item.fecha_evento_anterior)}
        </FilaAntes>
        <FilaAntes icono={ICONOS.reloj} tachado={cambioHora}>
          {formatHora(item.hora_inicio_anterior)} – {formatHora(item.hora_fin_anterior)}
        </FilaAntes>
        <FilaAntes icono={ICONOS.servicio} tachado={cambioServicio}>
          {item.tipo_servicio_anterior || '—'}
        </FilaAntes>
        <FilaAntes icono={ICONOS.persona} tachado={nombres.length > 0}>
          {nombres.length ? nombres.join(', ') : 'Sin recreador previo'}
        </FilaAntes>
      </div>

      <div className="flex sm:flex-col items-center justify-center">
        <span className="sm:hidden w-8 h-8 rounded-full bg-[#1a6b3a] text-white flex items-center justify-center font-bold">↓</span>
        <span className="hidden sm:flex w-9 h-9 rounded-full bg-[#1a6b3a] text-white items-center justify-center font-bold">→</span>
      </div>

      <div className="rounded-md bg-white border border-emerald-200 border-l-4 border-l-[#1a6b3a] p-3 space-y-2.5">
        <p className="text-[10px] font-bold uppercase tracking-wider text-[#1a6b3a]">Ahora · propuesta nueva</p>
        <FilaAhora icono={ICONOS.cal}>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-semibold">{formatFechaLarga(item.fecha_evento_nueva)}</span>
            {cambioFecha && pillFecha && (
              <Chip tono={pillFecha.tono === 'ambar' ? 'ambar' : 'verde'}>{pillFecha.texto}</Chip>
            )}
          </div>
        </FilaAhora>
        <FilaAhora icono={ICONOS.reloj}>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span>{formatHora(item.hora_inicio_nueva)} – {formatHora(item.hora_fin_nueva)}</span>
            {cambioHora && <Chip tono="azul">Nuevo horario</Chip>}
          </div>
        </FilaAhora>
        <FilaAhora icono={ICONOS.servicio}>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span>{item.tipo_servicio_nueva || '—'}</span>
            {cambioServicio && <Chip tono="verde">Otro servicio</Chip>}
          </div>
        </FilaAhora>
        <FilaAhora icono={ICONOS.persona}>
          <Chip tono="naranja">Por asignar — requiere reasignación</Chip>
        </FilaAhora>
      </div>
    </div>
  )
}

export default function ReprogramacionReviewModal({
  solicitud: s,
  onClose,
  onVerDetalle,
  onAprobar,
  onRechazar,
}) {
  const lista = s.reprogramaciones || []
  const ultima = lista[lista.length - 1]
  const previas = lista.slice(0, -1)
  const [historialAbierto, setHistorialAbierto] = useState(false)
  const nombres = nombresRecreadores(ultima?.recreadores_anteriores)
  const pedidoPor = ultima?.solicitado_por_nombre || s.promotor_nombre
  const cuando = formatPedidoEn(ultima?.created_at)
  const motivo = ultima?.motivo || s.motivo_reprogramacion

  return (
    <ModalOverlay onClose={onClose} className="items-center p-4 sm:p-6">
      {({ requestClose }) => (
      <div
        className="modal-panel bg-white rounded-md w-full max-w-xl max-h-[90dvh] flex flex-col overflow-hidden shadow-xl"
        data-testid="reprogramacion-review-modal"
      >
        <div className="bg-[#0F172A] px-5 py-4 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[#B45309] text-white">
              Reprogramación por aprobar
            </span>
            <h2 className="text-white font-bold text-lg mt-2 truncate">{s.empresa}</h2>
            {(pedidoPor || cuando) && (
              <p className="text-slate-300 text-xs mt-0.5">
                Pedido por {pedidoPor || 'comercial'}
                {cuando ? ` · ${cuando}` : ''}
              </p>
            )}
          </div>
          <button type="button" onClick={requestClose} className="text-slate-300 hover:text-white p-2" aria-label="Cerrar">
            ✕
          </button>
        </div>

        <div className="flex-1 min-h-0 px-5 py-4 space-y-3 overflow-y-auto overflow-x-hidden overscroll-contain bg-white">
          {motivo && (
            <div className="rounded-md border border-[#FDE68A] dark:border-amber-400/35 border-l-4 border-l-[#D97706] dark:border-l-amber-500 bg-[#FFFBEB] dark:bg-amber-500/15 px-3 py-2.5">
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#78350F] dark:text-amber-200">
                <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M12 18a9 9 0 110-18 9 9 0 010 18z" />
                </svg>
                Motivo de la reprogramación
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-[#92400E] dark:text-amber-300">{motivo}</p>
            </div>
          )}

          <Comparativa3B item={ultima} />

          <div className="rounded-md border border-[#E5E7EB] bg-[#F8FAFC] p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">Recreadores anteriores</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {nombres.length ? nombres.map((nombre) => (
                <span
                  key={nombre}
                  className="inline-flex items-center rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#166534]"
                >
                  {nombre}
                </span>
              )) : (
                <span className="text-sm text-[#64748B]">Sin recreador previo</span>
              )}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-[#64748B]">
              Al aprobar hay que reasignar recreadores. Si rechazas, vuelve a Programado con la fecha, el horario y los recreadores originales.
            </p>
          </div>

          {previas.length > 0 && (
            <div>
              <button
                type="button"
                className="text-xs font-semibold text-[#1a6b3a] hover:underline"
                onClick={() => setHistorialAbierto((v) => !v)}
              >
                {historialAbierto ? 'Ocultar historial' : `Ver historial (${previas.length})`}
              </button>
              {historialAbierto && (
                <div className="mt-3 space-y-3">
                  {previas.map((h) => (
                    <div key={h.id} className="rounded-md border border-slate-200 p-3 space-y-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Versión {h.version}</p>
                      {h.motivo && <p className="text-xs text-slate-600">{h.motivo}</p>}
                      <Comparativa3B item={h} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="bg-[#F8FAFC] border-t border-[#E5E7EB] px-5 py-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              className="text-sm font-semibold text-[#1A6B3A] hover:underline text-left"
              onClick={() => onVerDetalle(s)}
            >
              Ver detalle
            </button>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                className="inline-flex items-center justify-center px-3 py-2 rounded-md border border-red-200 text-red-700 bg-white hover:bg-red-50 text-[11px] font-semibold"
                onClick={() => onRechazar(s)}
              >
                Rechazar
              </button>
              <button
                type="button"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-[#1A6B3A] text-white hover:bg-[#14532D] text-[11px] font-semibold uppercase tracking-wider"
                onClick={() => onAprobar(s)}
              >
                Aprobar y reasignar
              </button>
            </div>
          </div>
        </div>
      </div>
      )}
    </ModalOverlay>
  )
}
