import { useCallback, useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import { notify } from '../utils/notify'
import ModalOverlay from './ui/ModalOverlay'
import BusSeatMap from './BusSeatMap'
import {
  CAPACIDAD_BUS,
  TIPOS_COMPRA,
  calcularTotales,
  diferenciaCategorias,
  money,
} from '../utils/cotizadorTurismo'

const PASOS = [
  { n: 1, titulo: 'Destino' },
  { n: 2, titulo: 'Tipo de compra' },
  { n: 3, titulo: 'Asientos' },
  { n: 4, titulo: 'Categorías' },
  { n: 5, titulo: 'Cotización' },
]

const inputCls = 'box-border w-full min-w-0 max-w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#1A6B3A]'

function Contador({ label, value, onChange, testId }) {
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white p-3" data-testid={testId}>
      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</p>
      <div className="mt-2 flex items-center gap-2">
        <button type="button" className="h-8 w-8 rounded-lg border border-[#E5E7EB]" onClick={() => onChange(Math.max(0, value - 1))}>−</button>
        <input
          type="number"
          min="0"
          className={`${inputCls} text-center`}
          value={value}
          onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
        />
        <button type="button" className="h-8 w-8 rounded-lg border border-[#E5E7EB]" onClick={() => onChange(value + 1)}>+</button>
      </div>
    </div>
  )
}

export default function CotizadorTurismoView({ onVolver }) {
  const [paso, setPaso] = useState(1)
  const [destinos, setDestinos] = useState([])
  const [tipos, setTipos] = useState(TIPOS_COMPRA)
  const [destino, setDestino] = useState(null)
  const [tipoCompra, setTipoCompra] = useState(null)
  const [capacidadBus, setCapacidadBus] = useState(CAPACIDAD_BUS)
  const [totalPersonas, setTotalPersonas] = useState(20)
  const [categorias, setCategorias] = useState({ pax_a: 0, pax_b: 0, pax_c: 0, pax_e: 0 })
  const [ninos, setNinos] = useState(0)
  const [cliente, setCliente] = useState('')
  const [cotizacion, setCotizacion] = useState(null)
  const [historial, setHistorial] = useState([])
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [modalCorreo, setModalCorreo] = useState(false)
  const [envio, setEnvio] = useState({ nombre_destinatario: '', correo_destino: '' })
  const [pdfUrl, setPdfUrl] = useState(null)

  const cargar = useCallback(async () => {
    setCargando(true)
    try {
      const [d, t, h] = await Promise.all([
        api.get('/cotizaciones-turismo/destinos'),
        api.get('/cotizaciones-turismo/tipos-compra'),
        api.get('/cotizaciones-turismo/'),
      ])
      setDestinos(d.data || [])
      if (t.data?.length) setTipos(t.data)
      setHistorial(h.data || [])
    } catch (e) {
      notify.apiError(e, 'No se pudo cargar el cotizador turístico')
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => { cargar() }, [cargar])

  const diferencia = diferenciaCategorias(totalPersonas, categorias)
  const totales = useMemo(
    () => calcularTotales(destino, categorias, ninos),
    [destino, categorias, ninos],
  )

  const elegirTipo = (tipo) => {
    setTipoCompra(tipo)
    setTotalPersonas(tipo.capacidad_sugerida)
    setCapacidadBus(tipo.capacidad_bus || CAPACIDAD_BUS)
  }

  const puedeSeguir = () => {
    if (paso === 1) return Boolean(destino)
    if (paso === 2) return Boolean(tipoCompra) && totalPersonas > 0
    if (paso === 3) return totalPersonas > 0
    if (paso === 4) return diferencia === 0 && totalPersonas > 0
    return true
  }

  const generar = async () => {
    if (!cliente.trim()) {
      notify.error('Indica el nombre del cliente')
      return
    }
    setGuardando(true)
    try {
      const { data } = await api.post('/cotizaciones-turismo/', {
        destino_id: destino.id,
        tipo_compra: tipoCompra.id,
        capacidad_bus: capacidadBus,
        total_personas: Number(totalPersonas),
        ...categorias,
        ninos_menores_4: ninos,
        cliente: cliente.trim(),
      })
      setCotizacion(data)
      setPaso(5)
      notify.success(`Cotización ${data.numero} generada`)
      await cargar()
    } catch (e) {
      notify.apiError(e, 'No se pudo generar la cotización')
    } finally {
      setGuardando(false)
    }
  }

  const abrirPdf = async (id = cotizacion?.id) => {
    if (!id) return
    try {
      const res = await api.get(`/cotizaciones-turismo/${id}/pdf`, { responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      if (pdfUrl) URL.revokeObjectURL(pdfUrl)
      setPdfUrl(url)
      window.open(url, '_blank', 'noopener')
    } catch (e) {
      notify.apiError(e, 'No se pudo generar el PDF')
    }
  }

  const descargarPdf = async (item = cotizacion) => {
    if (!item) return
    try {
      const res = await api.get(`/cotizaciones-turismo/${item.id}/pdf`, { responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = `${item.numero}.pdf`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      notify.apiError(e, 'No se pudo descargar el PDF')
    }
  }

  const enviarCorreo = async (e) => {
    e.preventDefault()
    if (!cotizacion) return
    try {
      const { data } = await api.post(`/cotizaciones-turismo/${cotizacion.id}/enviar`, envio)
      setModalCorreo(false)
      if (data.modo === 'sin_smtp' && data.mailto) {
        notify.success('Destinatario registrado. Abre tu correo para enviar el PDF.')
        window.location.href = data.mailto
      } else {
        notify.success(data.detalle || 'Cotización enviada')
      }
      const actualizada = await api.get(`/cotizaciones-turismo/${cotizacion.id}`)
      setCotizacion(actualizada.data)
      await cargar()
    } catch (err) {
      notify.apiError(err, 'No se pudo registrar el envío')
    }
  }

  const abrirHistorial = async (item) => {
    try {
      const { data } = await api.get(`/cotizaciones-turismo/${item.id}`)
      setCotizacion(data)
      setPaso(5)
    } catch (e) {
      notify.apiError(e, 'No se pudo abrir la cotización')
    }
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#F8FAFC] pb-28 text-[#0F172A]" data-testid="cotizador-turismo">
      <div className="mb-4">
        <button type="button" onClick={onVolver} className="mb-2 text-sm font-semibold text-[#1A6B3A]">
          ← Volver a Cotizaciones
        </button>
        <h1 className="text-xl font-bold tracking-tight">Cotizar plan turístico</h1>
        <p className="text-sm text-slate-500">Destinos publicados de Turismo Comfenalco Tolima.</p>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {PASOS.map((p) => (
          <div
            key={p.n}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              paso === p.n ? 'bg-[#1A6B3A] text-white' : paso > p.n ? 'bg-emerald-50 text-[#1A6B3A]' : 'bg-white text-slate-400 border border-[#E5E7EB]'
            }`}
          >
            {p.n}. {p.titulo}
          </div>
        ))}
      </div>

      {cargando ? (
        <p className="rounded-2xl border border-[#E5E7EB] bg-white p-6 text-sm text-slate-500">Cargando destinos publicados…</p>
      ) : (
        <>
          {paso === 1 && (
            <section data-testid="paso-destino">
              <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Tarifas provisionales de referencia web. La estructura queda lista para conectar la base oficial de Turismo.
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {destinos.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    data-testid={`destino-${d.slug}`}
                    onClick={() => setDestino(d)}
                    className={`rounded-2xl border bg-white p-4 text-left ${
                      destino?.id === d.id ? 'border-[#1A6B3A] ring-2 ring-[#1A6B3A]/20' : 'border-[#E5E7EB]'
                    }`}
                  >
                    <p className="text-xs font-semibold uppercase text-[#1A6B3A]">{d.tipo} · {d.duracion}</p>
                    <h2 className="mt-1 text-lg font-bold">{d.nombre}</h2>
                    <p className="mt-2 line-clamp-3 text-sm text-slate-500">{d.descripcion}</p>
                    <div className="mt-3 grid grid-cols-4 gap-1 text-center text-[11px]">
                      {['A', 'B', 'C', 'E'].map((c) => (
                        <div key={c} className="rounded-lg bg-slate-50 px-1 py-1">
                          <p className="font-bold">Cat. {c}</p>
                          <p>{money(d.tarifas?.[c])}</p>
                        </div>
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {paso === 2 && (
            <section className="grid gap-3 md:grid-cols-2" data-testid="paso-tipo-compra">
              {tipos.map((tipo) => (
                <button
                  key={tipo.id}
                  type="button"
                  data-testid={`tipo-${tipo.id}`}
                  onClick={() => elegirTipo(tipo)}
                  className={`rounded-2xl border bg-white p-5 text-left ${
                    tipoCompra?.id === tipo.id ? 'border-[#1A6B3A] ring-2 ring-[#1A6B3A]/20' : 'border-[#E5E7EB]'
                  }`}
                >
                  <h2 className="text-lg font-bold">{tipo.nombre}</h2>
                  <p className="mt-1 text-sm text-slate-500">{tipo.descripcion}</p>
                  <p className="mt-3 text-sm font-semibold text-[#1A6B3A]">Sugerido: {tipo.capacidad_sugerida} personas</p>
                </button>
              ))}
              {tipoCompra && (
                <div className="md:col-span-2 rounded-2xl border border-[#E5E7EB] bg-white p-4">
                  <label className="block text-sm">
                    <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Personas / asientos (editable)
                    </span>
                    <input
                      type="number"
                      min="1"
                      data-testid="total-personas"
                      className={inputCls}
                      value={totalPersonas}
                      onChange={(e) => setTotalPersonas(Math.max(1, Number(e.target.value) || 1))}
                    />
                  </label>
                </div>
              )}
            </section>
          )}

          {paso === 3 && (
            <section className="grid gap-4 lg:grid-cols-[280px_1fr]" data-testid="paso-asientos">
              <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
                <label className="block text-sm">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Número de personas
                  </span>
                  <input
                    type="number"
                    min="1"
                    className={inputCls}
                    value={totalPersonas}
                    onChange={(e) => setTotalPersonas(Math.max(1, Number(e.target.value) || 1))}
                  />
                </label>
                <p className="mt-3 text-sm text-slate-500">
                  Capacidad referencial por bus: {capacidadBus} puestos.
                </p>
              </div>
              <BusSeatMap totalPersonas={totalPersonas} capacidadBus={capacidadBus} />
            </section>
          )}

          {paso === 4 && (
            <section data-testid="paso-categorias">
              <div className="mb-4">
                <BusSeatMap totalPersonas={totalPersonas} capacidadBus={capacidadBus} />
              </div>
              <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Contador label="Categoría A" value={categorias.pax_a} testId="cat-a" onChange={(v) => setCategorias((c) => ({ ...c, pax_a: v }))} />
                <Contador label="Categoría B" value={categorias.pax_b} testId="cat-b" onChange={(v) => setCategorias((c) => ({ ...c, pax_b: v }))} />
                <Contador label="Categoría C" value={categorias.pax_c} testId="cat-c" onChange={(v) => setCategorias((c) => ({ ...c, pax_c: v }))} />
                <Contador label="Categoría E (Particulares)" value={categorias.pax_e} testId="cat-e" onChange={(v) => setCategorias((c) => ({ ...c, pax_e: v }))} />
              </div>
              <div className="mb-3 rounded-xl border border-[#E5E7EB] bg-white p-3">
                <Contador label="Niños menores de 4 años (solo seguro)" value={ninos} testId="ninos-seguro" onChange={setNinos} />
              </div>
              <div className={`rounded-xl px-3 py-2 text-sm ${diferencia === 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-orange-50 text-orange-800'}`} data-testid="validacion-categorias">
                {diferencia === 0
                  ? `El reparto coincide con ${totalPersonas} personas.`
                  : diferencia > 0
                    ? `Faltan ${diferencia} personas por asignar.`
                    : `Sobran ${Math.abs(diferencia)} personas en el reparto.`}
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-sm">
                <p>Subtotal A: <b>{money(totales.subA)}</b></p>
                <p>Subtotal B: <b>{money(totales.subB)}</b></p>
                <p>Subtotal C: <b>{money(totales.subC)}</b></p>
                <p>Subtotal E: <b>{money(totales.subE)}</b></p>
              </div>
              <p className="mt-2 text-lg font-bold text-[#1A6B3A]">Total estimado {money(totales.total)}</p>
              <label className="mt-4 block text-sm">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Nombre del cliente</span>
                <input className={inputCls} data-testid="cliente-cotizacion" value={cliente} onChange={(e) => setCliente(e.target.value)} />
              </label>
            </section>
          )}

          {paso === 5 && cotizacion && (
            <section className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5" data-testid="tarjeta-cotizacion">
              <p className="text-xs font-semibold text-[#1A6B3A]">{cotizacion.numero}</p>
              <h2 className="text-xl font-bold">{cotizacion.destino_nombre}</h2>
              <p className="text-sm text-slate-500">{cotizacion.cliente} · {cotizacion.tipo_compra_nombre} · {cotizacion.total_personas} personas</p>
              {cotizacion.aviso_tarifas && (
                <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{cotizacion.aviso_tarifas}</p>
              )}
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="py-2 text-left">Categoría</th>
                      <th>Tarifa</th>
                      <th>Cant.</th>
                      <th className="text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(cotizacion.lineas || []).filter((l) => l.cantidad).map((l) => (
                      <tr key={l.categoria} className="border-t border-[#E5E7EB]">
                        <td className="py-2">{l.etiqueta}</td>
                        <td className="py-2 text-center">{money(l.tarifa)}</td>
                        <td className="py-2 text-center">{l.cantidad}</td>
                        <td className="py-2 text-right font-semibold">{money(l.subtotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-right text-2xl font-bold text-[#1A6B3A]">{money(cotizacion.total)}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" data-testid="btn-ver-pdf" onClick={() => abrirPdf()} className="rounded-lg bg-[#1A6B3A] px-4 py-2 text-sm font-semibold text-white">
                  Generar / Ver PDF
                </button>
                <button type="button" data-testid="btn-descargar-pdf" onClick={() => descargarPdf()} className="rounded-lg border border-[#1A6B3A] px-4 py-2 text-sm font-semibold text-[#1A6B3A]">
                  Descargar PDF
                </button>
                <button
                  type="button"
                  data-testid="btn-enviar-correo"
                  onClick={() => {
                    setEnvio({
                      nombre_destinatario: cotizacion.nombre_destinatario || cotizacion.cliente || '',
                      correo_destino: cotizacion.correo_destino || '',
                    })
                    setModalCorreo(true)
                  }}
                  className="rounded-lg border border-[#E5E7EB] px-4 py-2 text-sm font-semibold"
                >
                  Enviar por correo / Reenviar PDF
                </button>
              </div>
            </section>
          )}

          {paso < 5 && (
            <div className="mt-4 flex justify-between gap-2">
              <button
                type="button"
                onClick={() => setPaso((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-[#E5E7EB] px-4 py-2 text-sm"
                disabled={paso === 1}
              >
                Atrás
              </button>
              {paso < 4 ? (
                <button
                  type="button"
                  data-testid="btn-siguiente"
                  disabled={!puedeSeguir()}
                  onClick={() => setPaso((p) => p + 1)}
                  className="rounded-lg bg-[#1A6B3A] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
                >
                  Siguiente
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="btn-generar-cotizacion"
                  disabled={!puedeSeguir() || guardando}
                  onClick={generar}
                  className="rounded-lg bg-[#1A6B3A] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
                >
                  Generar cotización
                </button>
              )}
            </div>
          )}
        </>
      )}

      <section className="mt-8" data-testid="historial-turismo">
        <h2 className="mb-3 text-lg font-bold">Historial de cotizaciones turísticas</h2>
        <div className="space-y-2">
          {historial.map((item) => (
            <div key={item.id} className="flex flex-col gap-2 rounded-xl border border-[#E5E7EB] bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
              <button type="button" className="text-left" onClick={() => abrirHistorial(item)}>
                <p className="text-sm font-semibold">{item.numero} · {item.destino_nombre}</p>
                <p className="text-xs text-slate-500">{item.cliente} · {money(item.total)}</p>
              </button>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="rounded-lg border px-3 py-1.5 text-xs font-semibold" onClick={() => abrirPdf(item.id)}>Ver PDF</button>
                <button type="button" className="rounded-lg border px-3 py-1.5 text-xs font-semibold" onClick={() => descargarPdf(item)}>Descargar</button>
                <button
                  type="button"
                  className="rounded-lg border px-3 py-1.5 text-xs font-semibold"
                  onClick={() => {
                    setCotizacion(item)
                    setEnvio({
                      nombre_destinatario: item.nombre_destinatario || item.cliente || '',
                      correo_destino: item.correo_destino || '',
                    })
                    setModalCorreo(true)
                  }}
                >
                  Reenviar
                </button>
              </div>
            </div>
          ))}
          {!historial.length && <p className="text-sm text-slate-400">Aún no hay cotizaciones turísticas guardadas.</p>}
        </div>
      </section>

      {modalCorreo && (
        <ModalOverlay onClose={() => setModalCorreo(false)} labelledBy="enviar-cotizacion-turismo">
          {({ requestClose }) => (
            <form onSubmit={enviarCorreo} className="modal-card max-w-md rounded-2xl bg-white shadow-xl" data-testid="modal-enviar-correo">
              <div className="border-b border-[#E5E7EB] px-4 py-3">
                <h3 id="enviar-cotizacion-turismo" className="text-lg font-bold">Enviar cotización</h3>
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
              <div className="flex justify-end gap-2 border-t border-[#E5E7EB] px-4 py-3">
                <button type="button" onClick={requestClose} className="rounded-lg border px-3 py-2 text-sm">Cancelar</button>
                <button type="submit" className="rounded-lg bg-[#1A6B3A] px-3 py-2 text-sm font-semibold text-white">Enviar / Registrar</button>
              </div>
            </form>
          )}
        </ModalOverlay>
      )}
    </div>
  )
}
