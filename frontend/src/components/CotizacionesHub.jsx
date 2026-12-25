import { useCallback, useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import { notify } from '../utils/notify'
import {
  etiquetaId,
  etiquetaPersonas,
  fechaEs,
  filtrarHistorial,
  money,
  totalHistorial,
  tonoEstado,
} from '../utils/cotizacionesHub'
import CotizacionesView from './CotizacionesView'
import CotizadorTurismoView from './CotizadorTurismoView'
import ResumenCotizacionModal from './ResumenCotizacionModal'
import ModalOverlay from './ui/ModalOverlay'

const inputCls = 'box-border w-full min-w-0 max-w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#1A6B3A] focus:ring-2 focus:ring-[#1A6B3A]/15'

function Miniatura({ item }) {
  const [fallo, setFallo] = useState(false)
  if (item.tipo === 'turismo' && item.foto && !fallo) {
    return (
      <img
        src={item.foto}
        alt={item.titulo || 'Destino turístico'}
        className="h-11 w-11 shrink-0 rounded-lg object-cover"
        onError={() => setFallo(true)}
      />
    )
  }
  if (item.tipo === 'turismo') {
    return (
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#0F4C29] text-[10px] font-bold text-white">
        PT
      </div>
    )
  }
  return (
    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#312E81] text-[11px] font-extrabold tracking-wide text-white">
      EV
    </div>
  )
}

function ChipId({ item }) {
  const etiqueta = etiquetaId(item)
  if (!etiqueta) return null
  return (
    <span className="inline-flex shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-slate-600">
      {etiqueta}
    </span>
  )
}

function ChipTipo({ tipo }) {
  if (tipo === 'turismo') {
    return (
      <span className="inline-flex rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#166534]">
        Plan Turístico
      </span>
    )
  }
  return (
    <span className="inline-flex rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[11px] font-semibold text-[#3730A3]">
      Evento
    </span>
  )
}

function EstadoPunto({ item }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
      <span className={`h-2 w-2 rounded-full ${tonoEstado(item.estado)}`} />
      {item.estado_label}
    </span>
  )
}

function Metricas({ metricas }) {
  const bloques = [
    { id: 'mes', label: 'Cotizaciones (mes)', valor: metricas?.cotizaciones_mes ?? 0 },
    { id: 'turismo', label: 'Planes turísticos', valor: metricas?.planes_turisticos ?? 0 },
    { id: 'monto', label: 'Monto cotizado', valor: money(metricas?.monto_cotizado ?? 0) },
  ]
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3" data-testid="hub-metricas">
      {bloques.map((bloque) => (
        <div key={bloque.id} className="rounded-xl border border-[#E2E8F0] bg-white px-2.5 py-2 shadow-sm sm:px-3">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 sm:text-[11px]">{bloque.label}</p>
          <p className="mt-1 truncate text-sm font-extrabold tabular-nums text-[#0F172A] sm:text-lg">{bloque.valor}</p>
        </div>
      ))}
    </div>
  )
}

function TarjetaPanoramica({
  testId, foto, overlay, pill, titulo, descripcion, checks, cta, onClick, ctaTestId,
}) {
  return (
    <article
      className="relative min-h-[280px] overflow-hidden rounded-2xl shadow-sm sm:min-h-[320px]"
      data-testid={testId}
    >
      <img src={foto} alt="" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0" style={{ background: overlay }} />
      <div className="relative z-10 flex h-full min-h-[280px] flex-col justify-between p-5 text-white sm:min-h-[320px] sm:p-6">
        <div>
          <span className="inline-flex rounded-full border border-white/25 bg-white/15 px-2.5 py-1 text-[11px] font-semibold backdrop-blur-sm">
            {pill}
          </span>
          <h2 className="mt-4 text-2xl font-extrabold tracking-tight">{titulo}</h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-white/85">{descripcion}</p>
        </div>
        <div>
          <ul className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium text-white/90">
            {checks.map((check) => (
              <li key={check}>✓ {check}</li>
            ))}
          </ul>
          <button
            type="button"
            data-testid={ctaTestId}
            onClick={onClick}
            className="inline-flex items-center rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-[#0F172A] shadow-sm hover:bg-slate-50"
          >
            {cta}
          </button>
        </div>
      </div>
    </article>
  )
}

export default function CotizacionesHub() {
  const [modo, setModo] = useState(null)
  const [eventoAbierto, setEventoAbierto] = useState(null)
  const [historial, setHistorial] = useState({ items: [], conteos: { todas: 0, turismo: 0, eventos: 0 }, metricas: {}, destinos_activos: 0 })
  const [cargando, setCargando] = useState(true)
  const [tipo, setTipo] = useState('todas')
  const [q, setQ] = useState('')
  const [envioItem, setEnvioItem] = useState(null)
  const [envio, setEnvio] = useState({ nombre_destinatario: '', correo_destino: '' })
  const [enviando, setEnviando] = useState(false)
  const [resumenItem, setResumenItem] = useState(null)
  const [turismoAbierto, setTurismoAbierto] = useState(null)

  const cargar = useCallback(async () => {
    setCargando(true)
    try {
      const { data } = await api.get('/cotizaciones-hub/')
      setHistorial({
        items: data.items || [],
        conteos: data.conteos || { todas: 0, turismo: 0, eventos: 0 },
        metricas: data.metricas || {},
        destinos_activos: data.destinos_activos || 0,
      })
    } catch (e) {
      notify.apiError(e, 'No se pudo cargar el centro de cotizaciones')
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => { cargar() }, [cargar])

  const visibles = useMemo(
    () => filtrarHistorial(historial.items, { tipo, q }),
    [historial.items, tipo, q],
  )

  const abrirPdf = async (item) => {
    try {
      const res = await api.get(`/cotizaciones-turismo/${item.origen_id}/pdf`, { responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      window.open(url, '_blank', 'noopener')
    } catch (e) {
      notify.apiError(e, 'No se pudo abrir el PDF')
    }
  }

  const abrirReenvio = (item) => {
    setEnvioItem(item)
    setEnvio({
      nombre_destinatario: item.nombre_destinatario || item.cliente || '',
      correo_destino: item.correo_destino || '',
    })
  }

  const enviarCorreo = async (e) => {
    e.preventDefault()
    if (!envioItem) return
    setEnviando(true)
    try {
      const { data } = await api.post(`/cotizaciones-turismo/${envioItem.origen_id}/enviar`, envio)
      setEnvioItem(null)
      if (data.modo === 'sin_smtp' && data.mailto) {
        notify.success('Destinatario registrado. Abre tu correo para enviar el PDF.')
        window.location.href = data.mailto
      } else {
        notify.success(data.detalle || 'Cotización enviada')
      }
      await cargar()
    } catch (err) {
      notify.apiError(err, 'No se pudo registrar el envío')
    } finally {
      setEnviando(false)
    }
  }

  const abrirEvento = (item) => {
    setResumenItem(null)
    setEventoAbierto({ id: item.origen_id, radicado: item.consecutivo })
    setModo('eventos')
  }

  const abrirTurismo = (item) => {
    setResumenItem(null)
    setTurismoAbierto(item?.origen_id || null)
    setModo('turismo')
  }

  const irACotizacion = (item) => {
    if (item.tipo === 'turismo') abrirTurismo(item)
    else abrirEvento(item)
  }

  const activarResumen = (event, item) => {
    if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return
    if (event.type === 'keydown') event.preventDefault()
    setResumenItem(item)
  }

  const detenerFila = (event) => {
    event.stopPropagation()
  }

  if (modo === 'turismo') {
    return (
      <CotizadorTurismoView
        cotizacionInicialId={turismoAbierto}
        onVolver={() => { setModo(null); setTurismoAbierto(null); cargar() }}
      />
    )
  }

  if (modo === 'eventos') {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-[#F8FAFC] pb-28 text-[#0F172A]" data-testid="cotizaciones-hub">
        <button
          type="button"
          onClick={() => { setModo(null); setEventoAbierto(null); cargar() }}
          className="mb-3 text-sm font-semibold text-[#1A6B3A]"
        >
          ← Volver a Cotizaciones
        </button>
        <CotizacionesView
          cotizacionInicialId={eventoAbierto?.id || null}
          busquedaInicial={eventoAbierto?.radicado || ''}
        />
      </div>
    )
  }

  const destinos = historial.destinos_activos || 0
  const tabs = [
    { id: 'todas', label: 'Todas', conteo: historial.conteos.todas },
    { id: 'turismo', label: 'Turismo', conteo: historial.conteos.turismo },
    { id: 'eventos', label: 'Eventos', conteo: historial.conteos.eventos },
  ]

  return (
    <div className="min-h-[calc(100vh-4rem)] overflow-x-hidden bg-[#F8FAFC] pb-28 text-[#0F172A]" data-testid="cotizaciones-hub">
      <header className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500">MÓDULO COMERCIAL</p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">Centro de Cotizaciones</h1>
          <p className="mt-1 max-w-xl text-sm text-slate-500">
            Prepara propuestas de eventos o planes turísticos y gestiona todo tu historial desde un solo lugar.
          </p>
        </div>
        <div className="w-full lg:w-[28rem]">
          <Metricas metricas={historial.metricas} />
        </div>
      </header>

      <div className="mb-5 grid gap-4 lg:grid-cols-[1.08fr_0.92fr]" data-testid="selector-cotizaciones">
        <TarjetaPanoramica
          testId="cotizar-plan-turistico"
          ctaTestId="cta-cotizar-turismo"
          foto="/turismo/tolu-covenas.jpg"
          overlay="linear-gradient(135deg, rgba(6, 44, 24, 0.92) 0%, rgba(15, 76, 41, 0.72) 55%, rgba(15, 76, 41, 0.25) 100%)"
          pill={`Turismo Comfenalco · ${destinos} destinos`}
          titulo="Cotizar Plan Turístico"
          descripcion="Elige un destino publicado, arma el cupo del bus y genera el PDF institucional de 3 hojas."
          checks={['PDF 3 hojas con portada', 'Envío directo por correo']}
          cta="Cotizar turismo →"
          onClick={() => { setTurismoAbierto(null); setModo('turismo') }}
        />
        <TarjetaPanoramica
          testId="cotizar-eventos"
          ctaTestId="cta-cotizar-evento"
          foto="/turismo/caike.jpg"
          overlay="linear-gradient(135deg, rgba(11, 18, 32, 0.93) 0%, rgba(15, 23, 42, 0.78) 55%, rgba(15, 23, 42, 0.35) 100%)"
          pill="Recreación y Eventos"
          titulo="Cotizar Eventos y Servicios"
          descripcion="Radica la solicitud empresarial y da seguimiento al flujo de cotización hasta la aprobación."
          checks={['Flujo empresarial', 'Seguimiento activo']}
          cta="Cotizar evento →"
          onClick={() => { setEventoAbierto(null); setModo('eventos') }}
        />
      </div>

      <section className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-sm" data-testid="historial-unificado">
        <div className="flex flex-col gap-3 border-b border-[#E2E8F0] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <h2 className="text-lg font-bold">Historial de lo cotizado</h2>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="inline-flex rounded-full border border-[#E2E8F0] bg-[#F8FAFC] p-0.5" data-testid="historial-tabs">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`tab-${tab.id}`}
                  onClick={() => setTipo(tab.id)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                    tipo === tab.id ? 'bg-[#0B1220] text-white' : 'text-slate-500'
                  }`}
                >
                  {tab.label} {tab.conteo}
                </button>
              ))}
            </div>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar ID, empresa, destino o CTU-"
              data-testid="historial-busqueda"
              className={`${inputCls} sm:w-[22rem]`}
            />
          </div>
        </div>

        {cargando ? (
          <p className="px-5 py-10 text-sm text-slate-500">Cargando historial…</p>
        ) : !historial.items.length ? (
          <div className="px-5 py-12 text-center" data-testid="historial-vacio">
            <p className="text-sm font-semibold text-[#0F172A]">Aún no hay cotizaciones registradas</p>
            <p className="mt-1 text-sm text-slate-500">Cuando prepares un plan turístico o un evento, aparecerá aquí con su estado y total.</p>
          </div>
        ) : !visibles.length ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">No hay cotizaciones que coincidan con este filtro.</p>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block" data-testid="historial-tabla">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-[#F8FAFC] text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Cotización / Cliente</th>
                    <th className="px-4 py-3">Tipo</th>
                    <th className="px-4 py-3">Personas</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Total</th>
                    <th className="px-5 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((item) => (
                    <tr
                      key={item.clave}
                      data-testid={`historial-fila-${item.clave}`}
                      tabIndex={0}
                      aria-label={`Ver resumen de ${item.consecutivo}`}
                      className="cursor-pointer border-t border-[#E2E8F0] transition-colors hover:bg-[#F8FAFC] focus-visible:bg-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1A6B3A]/30"
                      onClick={() => setResumenItem(item)}
                      onKeyDown={(event) => activarResumen(event, item)}
                    >
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <Miniatura item={item} />
                          <div className="min-w-0">
                            <div className="flex min-w-0 items-center gap-2">
                              <ChipId item={item} />
                              <p className="truncate font-semibold">{item.consecutivo} · {item.titulo}</p>
                            </div>
                            <p className="truncate text-xs text-slate-500">{item.cliente} · {fechaEs(item.fecha)}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3"><ChipTipo tipo={item.tipo} /></td>
                      <td className="px-4 py-3 tabular-nums">{etiquetaPersonas(item)}</td>
                      <td className="px-4 py-3"><EstadoPunto item={item} /></td>
                      <td className="px-4 py-3 font-semibold tabular-nums">{totalHistorial(item)}</td>
                      <td className="px-5 py-3">
                        <div className="flex justify-end gap-2">
                          {item.tipo === 'turismo' ? (
                            <>
                              <button type="button" className="rounded-md border border-[#E2E8F0] px-2.5 py-1 text-xs font-semibold hover:bg-slate-50" onClick={(event) => { detenerFila(event); abrirPdf(item) }}>
                                Ver PDF
                              </button>
                              <button type="button" className="rounded-md border border-[#E2E8F0] px-2.5 py-1 text-xs font-semibold hover:bg-slate-50" onClick={(event) => { detenerFila(event); abrirReenvio(item) }}>
                                Reenviar
                              </button>
                            </>
                          ) : (
                            <button type="button" className="rounded-md border border-[#E2E8F0] px-2.5 py-1 text-xs font-semibold hover:bg-slate-50" onClick={(event) => { detenerFila(event); abrirEvento(item) }}>
                              Abrir
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-2.5 p-3 md:hidden" data-testid="historial-cards">
              {visibles.map((item) => (
                <article
                  key={item.clave}
                  data-testid={`historial-tarjeta-${item.clave}`}
                  tabIndex={0}
                  role="button"
                  aria-label={`Ver resumen de ${item.consecutivo}`}
                  className="cursor-pointer rounded-xl border border-[#E2E8F0] bg-white p-3 transition-colors hover:bg-[#F8FAFC] focus-visible:bg-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A6B3A]/30"
                  onClick={() => setResumenItem(item)}
                  onKeyDown={(event) => activarResumen(event, item)}
                >
                  <div className="flex items-start gap-3">
                    <Miniatura item={item} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <ChipId item={item} />
                        <p className="break-words text-sm font-semibold">{item.consecutivo} · {item.titulo}</p>
                      </div>
                      <p className="break-words text-xs text-slate-500">{item.cliente} · {fechaEs(item.fecha)}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <ChipTipo tipo={item.tipo} />
                        <EstadoPunto item={item} />
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                        <span className="tabular-nums text-slate-600">{etiquetaPersonas(item)} personas</span>
                        <span className="font-semibold tabular-nums">{totalHistorial(item)}</span>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {item.tipo === 'turismo' ? (
                          <>
                            <button type="button" className="rounded-md border border-[#E2E8F0] px-2.5 py-1 text-xs font-semibold" onClick={(event) => { detenerFila(event); abrirPdf(item) }}>Ver PDF</button>
                            <button type="button" className="rounded-md border border-[#E2E8F0] px-2.5 py-1 text-xs font-semibold" onClick={(event) => { detenerFila(event); abrirReenvio(item) }}>Reenviar</button>
                          </>
                        ) : (
                          <button type="button" className="rounded-md border border-[#E2E8F0] px-2.5 py-1 text-xs font-semibold" onClick={(event) => { detenerFila(event); abrirEvento(item) }}>Abrir</button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </section>

      {resumenItem && (
        <ResumenCotizacionModal
          item={resumenItem}
          onClose={() => setResumenItem(null)}
          onIrCotizacion={irACotizacion}
          onVerPdf={abrirPdf}
        />
      )}

      {envioItem && (
        <ModalOverlay onClose={() => setEnvioItem(null)} labelledBy="reenviar-cotizacion-hub">
          {({ requestClose }) => (
            <form onSubmit={enviarCorreo} className="modal-card max-w-md rounded-2xl bg-white shadow-xl" data-testid="modal-reenviar-hub">
              <div className="border-b border-[#E2E8F0] px-4 py-3">
                <h3 id="reenviar-cotizacion-hub" className="text-lg font-bold">Reenviar cotización</h3>
                <p className="text-xs text-slate-500">{envioItem.consecutivo} · {envioItem.titulo}</p>
              </div>
              <div className="space-y-3 px-4 py-4">
                <label className="block text-sm">
                  <span className="mb-1 block text-xs font-semibold uppercase text-slate-500">A nombre de quién</span>
                  <input required className={inputCls} value={envio.nombre_destinatario} onChange={(e) => setEnvio({ ...envio, nombre_destinatario: e.target.value })} />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-xs font-semibold uppercase text-slate-500">Correo destino</span>
                  <input required type="email" className={inputCls} value={envio.correo_destino} onChange={(e) => setEnvio({ ...envio, correo_destino: e.target.value })} />
                </label>
              </div>
              <div className="flex justify-end gap-2 border-t border-[#E2E8F0] px-4 py-3">
                <button type="button" onClick={requestClose} className="btn-secondary">Cancelar</button>
                <button type="submit" disabled={enviando} className="btn-primary">Enviar / Registrar</button>
              </div>
            </form>
          )}
        </ModalOverlay>
      )}
    </div>
  )
}
