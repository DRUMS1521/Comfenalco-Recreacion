import { useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import { notify } from '../utils/notify'
import { getErrorMessage } from '../utils/apiError'
import ModalOverlay from './ui/ModalOverlay'
import { BTN_CANCEL } from './ui/btnCancel'
import {
  PRESETS_CADUCIDAD,
  formatearCaducidadBogota,
  urlPublicaEnlace,
} from '../utils/enlacePublico'
import {
  CLASE_FILA_CLICKEABLE,
  CLASE_TARJETA_CLICKEABLE,
  detenerPropagacion,
  manejarTeclaFila,
} from '../utils/filaClickeable'

const ESTADO_CLS = {
  Activo: 'border-[#BBF7D0] bg-[#ECFDF5] text-[#166534]',
  Vencido: 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]',
  Revocado: 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]',
}

async function copiarTexto(texto) {
  if (navigator?.clipboard?.writeText) {
    await navigator.clipboard.writeText(texto)
    return
  }
  const area = document.createElement('textarea')
  area.value = texto
  document.body.appendChild(area)
  area.select()
  document.execCommand('copy')
  document.body.removeChild(area)
}

export default function EnlacesTemporalesPanel({ onClose }) {
  const [enlaces, setEnlaces] = useState([])
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [preset, setPreset] = useState('24h')
  const [personalizado, setPersonalizado] = useState(false)
  const [expiraEn, setExpiraEn] = useState('')
  const [etiqueta, setEtiqueta] = useState('')
  const [error, setError] = useState('')
  const [revocarTarget, setRevocarTarget] = useState(null)
  const [revocando, setRevocando] = useState(false)
  const [detalle, setDetalle] = useState(null)

  const cargar = async () => {
    setCargando(true)
    try {
      const { data } = await api.get('/enlaces-publicos/')
      setEnlaces(Array.isArray(data) ? data : [])
    } catch (err) {
      notify.apiError(err, 'No se pudieron cargar los enlaces temporales')
    } finally {
      setCargando(false)
    }
  }

  useEffect(() => {
    cargar()
  }, [])

  const minLocal = useMemo(() => {
    const ahora = new Date()
    ahora.setMinutes(ahora.getMinutes() + 5)
    const pad = (n) => String(n).padStart(2, '0')
    return `${ahora.getFullYear()}-${pad(ahora.getMonth() + 1)}-${pad(ahora.getDate())}T${pad(ahora.getHours())}:${pad(ahora.getMinutes())}`
  }, [])

  const crear = async (e) => {
    e.preventDefault()
    setError('')
    const payload = { etiqueta: etiqueta.trim() || null }
    if (personalizado) {
      if (!expiraEn) {
        setError('Indica la fecha y hora de caducidad')
        return
      }
      payload.expira_en = expiraEn
    } else {
      payload.preset = preset
    }
    setGuardando(true)
    try {
      const { data } = await api.post('/enlaces-publicos/', payload)
      notify.success('Enlace temporal generado')
      setEtiqueta('')
      await cargar()
      const url = urlPublicaEnlace(data.token)
      try {
        await copiarTexto(url)
        notify.success('Enlace copiado al portapapeles')
      } catch {
        /* el listado permite copiarlo después */
      }
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudo generar el enlace'))
    } finally {
      setGuardando(false)
    }
  }

  const copiar = async (enlace) => {
    try {
      await copiarTexto(urlPublicaEnlace(enlace.token))
      notify.success('Enlace copiado')
    } catch {
      notify.error('No se pudo copiar el enlace')
    }
  }

  const confirmarRevocar = async () => {
    if (!revocarTarget) return
    setRevocando(true)
    try {
      await api.post(`/enlaces-publicos/${revocarTarget.id}/revocar`)
      notify.success('Enlace revocado')
      setRevocarTarget(null)
      await cargar()
    } catch (err) {
      notify.apiError(err, 'No se pudo revocar el enlace')
    } finally {
      setRevocando(false)
    }
  }

  return (
    <>
      <ModalOverlay onClose={onClose} isSubmitting={guardando || revocando}>
        {({ requestClose }) => (
          <div
            className="bg-white rounded-md border border-[#E5E7EB] w-full max-w-4xl max-h-[92dvh] flex flex-col overflow-hidden"
            data-testid="enlaces-temporales-panel"
          >
            <div className="bg-[#0F172A] border-b-2 border-[#1A6B3A] px-5 py-4 flex items-start justify-between gap-3 shrink-0">
              <div>
                <h2 className="text-white font-bold text-base">Enlaces temporales</h2>
                <p className="text-slate-300 text-xs mt-0.5">
                  Genera un enlace para que un área radique solicitudes sin iniciar sesión.
                </p>
              </div>
              <button type="button" onClick={requestClose} className="text-slate-300 hover:text-white p-2" aria-label="Cerrar">
                ✕
              </button>
            </div>

            <div className="overflow-y-auto flex-1 min-h-0 p-5 space-y-5">
              <form onSubmit={crear} className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-4 space-y-3" data-testid="form-crear-enlace">
                <p className="text-sm font-semibold text-[#0F172A]">Nuevo enlace</p>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1" htmlFor="enlace-etiqueta">
                    Etiqueta (opcional)
                  </label>
                  <input
                    id="enlace-etiqueta"
                    value={etiqueta}
                    onChange={(e) => setEtiqueta(e.target.value)}
                    placeholder="Área o referencia"
                    className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A]"
                    data-testid="enlace-etiqueta"
                  />
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#334155] mb-2">Caducidad (hora de Bogotá)</p>
                  <div className="flex flex-wrap gap-2">
                    {PRESETS_CADUCIDAD.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => { setPersonalizado(false); setPreset(item.id) }}
                        className={`rounded-md border px-3 py-1.5 text-xs font-semibold ${
                          !personalizado && preset === item.id
                            ? 'border-[#1A6B3A] bg-[#1A6B3A] text-white'
                            : 'border-[#CBD5E1] bg-white text-[#0F172A]'
                        }`}
                        data-testid={`preset-${item.id}`}
                      >
                        {item.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setPersonalizado(true)}
                      className={`rounded-md border px-3 py-1.5 text-xs font-semibold ${
                        personalizado
                          ? 'border-[#1A6B3A] bg-[#1A6B3A] text-white'
                          : 'border-[#CBD5E1] bg-white text-[#0F172A]'
                      }`}
                      data-testid="preset-personalizado"
                    >
                      Fecha y hora exacta
                    </button>
                  </div>
                </div>
                {personalizado && (
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1" htmlFor="enlace-expira">
                      Vence el
                    </label>
                    <input
                      id="enlace-expira"
                      type="datetime-local"
                      min={minLocal}
                      value={expiraEn}
                      onChange={(e) => setExpiraEn(e.target.value)}
                      className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A]"
                      data-testid="enlace-expira"
                    />
                  </div>
                )}
                {error && <p className="text-sm text-[#B91C1C]">{error}</p>}
                <button
                  type="submit"
                  disabled={guardando}
                  className="inline-flex items-center justify-center rounded-md bg-[#16A34A] hover:bg-[#1A6B3A] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  data-testid="btn-generar-enlace"
                >
                  {guardando ? 'Generando…' : 'Generar enlace'}
                </button>
              </form>

              <div>
                <p className="text-sm font-semibold text-[#0F172A] mb-2">Enlaces generados</p>
                {cargando ? (
                  <p className="text-sm text-[#64748B]">Cargando enlaces…</p>
                ) : enlaces.length === 0 ? (
                  <p className="text-sm text-[#64748B]" data-testid="enlaces-vacios">Aún no hay enlaces temporales.</p>
                ) : (
                  <div data-testid="lista-enlaces">
                  <div className="space-y-2 md:hidden" data-testid="lista-enlaces-movil">
                    {enlaces.map((enlace) => (
                      <article
                        key={enlace.id}
                        className={`rounded-xl border border-[#E5E7EB] bg-white p-3 ${CLASE_TARJETA_CLICKEABLE}`}
                        data-testid={`enlace-card-${enlace.id}`}
                        tabIndex={0}
                        aria-label={`Ver detalle de ${enlace.etiqueta || 'enlace temporal'}`}
                        onClick={() => setDetalle(enlace)}
                        onKeyDown={manejarTeclaFila(() => setDetalle(enlace))}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-[#0F172A]">{enlace.etiqueta || 'Sin etiqueta'}</p>
                            <p className="text-xs text-[#64748B]">{enlace.creado_por_nombre}</p>
                          </div>
                          <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${ESTADO_CLS[enlace.estado] || ESTADO_CLS.Vencido}`}>
                            {enlace.estado}
                          </span>
                        </div>
                        <p className="mt-2 text-xs text-[#334155]">Vence: {formatearCaducidadBogota(enlace.expires_at)}</p>
                        <p className="text-xs text-[#334155]">Solicitudes: {enlace.solicitudes_count || 0}</p>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={detenerPropagacion(() => copiar(enlace))}
                            className="rounded-md border border-[#1A6B3A] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#1A6B3A]"
                          >
                            Copiar enlace
                          </button>
                          {enlace.estado === 'Activo' && (
                            <button
                              type="button"
                              onClick={detenerPropagacion(() => setRevocarTarget(enlace))}
                              className="rounded-md bg-[#DC2626] hover:bg-[#B91C1C] px-2.5 py-1.5 text-[11px] font-semibold text-white"
                            >
                              Revocar
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                  <div className="hidden overflow-x-auto rounded-xl border border-[#E5E7EB] md:block">
                    <table className="min-w-full text-left text-sm">
                      <thead className="bg-[#F8FAFC] text-[11px] uppercase tracking-wide text-[#64748B]">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Etiqueta</th>
                          <th className="px-3 py-2 font-semibold">Creador</th>
                          <th className="px-3 py-2 font-semibold">Vence</th>
                          <th className="px-3 py-2 font-semibold">Solicitudes</th>
                          <th className="px-3 py-2 font-semibold">Estado</th>
                          <th className="px-3 py-2 font-semibold">Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {enlaces.map((enlace) => (
                          <tr
                            key={enlace.id}
                            className={`border-t border-[#E5E7EB] ${CLASE_FILA_CLICKEABLE}`}
                            data-testid={`enlace-fila-${enlace.id}`}
                            tabIndex={0}
                            aria-label={`Ver detalle de ${enlace.etiqueta || 'enlace temporal'}`}
                            onClick={() => setDetalle(enlace)}
                            onKeyDown={manejarTeclaFila(() => setDetalle(enlace))}
                          >
                            <td className="px-3 py-2 text-[#0F172A]">{enlace.etiqueta || 'Sin etiqueta'}</td>
                            <td className="px-3 py-2 text-[#334155]">{enlace.creado_por_nombre}</td>
                            <td className="px-3 py-2 text-[#334155] whitespace-nowrap">{formatearCaducidadBogota(enlace.expires_at)}</td>
                            <td className="px-3 py-2 text-[#334155]">{enlace.solicitudes_count || 0}</td>
                            <td className="px-3 py-2">
                              <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${ESTADO_CLS[enlace.estado] || ESTADO_CLS.Vencido}`}>
                                {enlace.estado}
                              </span>
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={detenerPropagacion(() => copiar(enlace))}
                                  className="rounded-md border border-[#1A6B3A] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1A6B3A]"
                                  data-testid={`btn-copiar-${enlace.id}`}
                                >
                                  Copiar enlace
                                </button>
                                {enlace.estado === 'Activo' && (
                                  <button
                                    type="button"
                                    onClick={detenerPropagacion(() => setRevocarTarget(enlace))}
                                    className="rounded-md bg-[#DC2626] hover:bg-[#B91C1C] px-2.5 py-1 text-[11px] font-semibold text-white"
                                    data-testid={`btn-revocar-${enlace.id}`}
                                  >
                                    Revocar
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </ModalOverlay>

      {detalle && (
        <ModalOverlay stacked onClose={() => setDetalle(null)} labelledBy="enlace-detalle-title">
          {({ requestClose }) => (
            <div className="bg-white rounded-md border border-[#E5E7EB] w-full max-w-md overflow-hidden" data-testid="enlace-detalle-modal">
              <div className="bg-[#0F172A] border-b-2 border-[#1A6B3A] px-5 py-4 flex items-start justify-between gap-3">
                <div>
                  <h3 id="enlace-detalle-title" className="text-white font-bold">Detalle del enlace</h3>
                  <p className="text-slate-300 text-xs mt-0.5">{detalle.etiqueta || 'Sin etiqueta'}</p>
                </div>
                <button type="button" onClick={requestClose} className="text-slate-300 hover:text-white p-1" aria-label="Cerrar">
                  ×
                </button>
              </div>
              <div className="px-5 py-4 space-y-2 text-sm text-[#334155]">
                <p><span className="font-semibold text-[#0F172A]">Creador:</span> {detalle.creado_por_nombre || '—'}</p>
                <p><span className="font-semibold text-[#0F172A]">Vence:</span> {formatearCaducidadBogota(detalle.expires_at)}</p>
                <p><span className="font-semibold text-[#0F172A]">Solicitudes:</span> {detalle.solicitudes_count || 0}</p>
                <p><span className="font-semibold text-[#0F172A]">Estado:</span> {detalle.estado}</p>
                <p className="break-all text-xs font-mono text-[#475569]">{urlPublicaEnlace(detalle.token)}</p>
              </div>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between bg-[#F8FAFC] border-t border-[#E5E7EB] px-5 py-3">
                <button type="button" onClick={requestClose} className={BTN_CANCEL}>Cerrar</button>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => copiar(detalle)}
                    className="rounded-md border border-[#1A6B3A] bg-white px-3 py-2 text-sm font-semibold text-[#1A6B3A]"
                  >
                    Copiar enlace
                  </button>
                  {detalle.estado === 'Activo' && (
                    <button
                      type="button"
                      onClick={() => { setRevocarTarget(detalle); setDetalle(null) }}
                      className="rounded-md bg-[#DC2626] hover:bg-[#B91C1C] px-3 py-2 text-sm font-semibold text-white"
                    >
                      Revocar
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </ModalOverlay>
      )}

      {revocarTarget && (
        <div className="modal-overlay modal-overlay-top" role="dialog" aria-modal="true" data-testid="revocar-enlace-modal">
          <div className="bg-white rounded-md border border-[#E5E7EB] w-full max-w-md overflow-hidden">
            <div className="bg-[#0F172A] border-b-2 border-[#F59E0B] px-5 py-4">
              <h3 className="text-white font-bold">Revocar enlace</h3>
            </div>
            <div className="px-5 py-4">
              <p className="text-sm text-[#111827]">
                El enlace {revocarTarget.etiqueta ? `“${revocarTarget.etiqueta}”` : `#${revocarTarget.id}`} dejará de aceptar solicitudes. Esta acción no se puede deshacer.
              </p>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between bg-[#F8FAFC] border-t border-[#E5E7EB] px-5 py-3">
              <button
                type="button"
                onClick={() => setRevocarTarget(null)}
                className="inline-flex items-center justify-center rounded-md border border-[#CBD5E1] bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A]"
              >
                Seguir editando
              </button>
              <button
                type="button"
                onClick={confirmarRevocar}
                disabled={revocando}
                className={BTN_CANCEL}
                data-testid="btn-confirmar-revocar"
              >
                Revocar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
