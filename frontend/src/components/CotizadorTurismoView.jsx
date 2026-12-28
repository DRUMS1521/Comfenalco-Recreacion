import { useCallback, useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import { notify } from '../utils/notify'
import ModalOverlay from './ui/ModalOverlay'
import { BTN_CANCEL } from './ui/btnCancel'
import ExecutivePageHeader from './ui/ExecutivePageHeader'
import BusSeatMap from './BusSeatMap'
import {
  CAPACIDAD_BUS,
  TIPOS_COMPRA,
  busesOcupados,
  calcularTotales,
  diferenciaCategorias,
  fotoDestino,
  money,
  sumaCategorias,
  tarifaDesde,
} from '../utils/cotizadorTurismo'

const PASOS = [
  { n: 1, titulo: 'Destino' },
  { n: 2, titulo: 'Cupo y Bus' },
  { n: 3, titulo: 'Categorías' },
  { n: 4, titulo: 'Cotización y PDF' },
]

const inputCls = 'box-border w-full min-w-0 max-w-full rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#1A6B3A] focus:ring-2 focus:ring-[#1A6B3A]/15'

function FotoDestino({ slug, nombre, className = '' }) {
  const [fallo, setFallo] = useState(false)
  if (!slug || fallo) {
    return (
      <div className={`flex items-end bg-gradient-to-br from-[#0F4C29] to-[#16A34A] p-3 text-white ${className}`}>
        <span className="text-sm font-semibold">{nombre || 'Destino turístico'}</span>
      </div>
    )
  }
  return (
    <img
      src={fotoDestino(slug)}
      alt={nombre || 'Destino turístico'}
      className={`object-cover ${className}`}
      onError={() => setFallo(true)}
    />
  )
}

function Contador({ label, value, onChange, testId }) {
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white p-3 shadow-sm" data-testid={testId}>
      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</p>
      <div className="mt-2 flex items-center gap-2">
        <button type="button" className="h-8 w-8 rounded-md border border-[#E5E7EB] text-[#1A6B3A]" onClick={() => onChange(Math.max(0, value - 1))}>−</button>
        <input
          type="number"
          min="0"
          className={`${inputCls} text-center`}
          value={value}
          onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
        />
        <button type="button" className="h-8 w-8 rounded-md border border-[#E5E7EB] text-[#1A6B3A]" onClick={() => onChange(value + 1)}>+</button>
      </div>
    </div>
  )
}

function ResumenVivo({
  destino, tipoCompra, totalPersonas, capacidadBus, categorias, ninos, totales, compacto = false,
}) {
  const asignadas = sumaCategorias(categorias)
  const buses = busesOcupados(totalPersonas, capacidadBus)
  return (
    <aside className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-sm" data-testid="resumen-vivo">
      <div className={`bg-gradient-to-r from-[#0F4C29] to-[#16A34A] text-white ${compacto ? 'px-3 py-2' : 'px-4 py-3'}`}>
        <p className="text-[11px] font-bold uppercase tracking-wider">Resumen en vivo</p>
        <p className="mt-0.5 text-sm font-semibold">{destino?.nombre || 'Elige un destino'}</p>
      </div>
      <div className={compacto ? 'p-3' : 'p-4'}>
        {destino ? (
          <FotoDestino slug={destino.slug} nombre={destino.nombre} className={`w-full rounded-xl ${compacto ? 'h-16' : 'h-28 xl:h-36'}`} />
        ) : (
          <div className={`flex items-center justify-center rounded-xl bg-[#F8FAFC] text-sm text-slate-400 ${compacto ? 'h-14' : 'h-24 xl:h-28'}`}>
            Elige un destino
          </div>
        )}
        <p className="mt-2 text-xs text-slate-500">{destino?.duracion || 'Duración por confirmar'}</p>
        <dl className="mt-2 space-y-1 text-sm">
          <div className="flex justify-between gap-2"><dt className="text-slate-500">Modalidad</dt><dd className="font-semibold">{tipoCompra?.nombre || '—'}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-slate-500">Personas / buses</dt><dd className="font-semibold">{totalPersonas || 0} · {buses || 0}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-slate-500">Categorías</dt><dd className="font-semibold">{asignadas} / {totalPersonas || 0}</dd></div>
          {!compacto && (
            <>
              <div className="flex justify-between gap-2 text-xs"><dt>A / B</dt><dd>{categorias.pax_a} / {categorias.pax_b}</dd></div>
              <div className="flex justify-between gap-2 text-xs"><dt>C / E</dt><dd>{categorias.pax_c} / {categorias.pax_e}</dd></div>
              <div className="flex justify-between gap-2 text-xs"><dt>Menores de 4 años</dt><dd>{ninos}</dd></div>
            </>
          )}
        </dl>
        <div className={`rounded-xl bg-gradient-to-br from-[#0F4C29] via-[#14532D] to-[#16A34A] text-white shadow-lg shadow-emerald-700/15 ${compacto ? 'mt-2 p-2.5' : 'mt-4 p-3'}`}>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-white/80">Total estimado</p>
          <p className={`font-extrabold tracking-tight ${compacto ? 'text-xl' : 'mt-1 text-2xl'}`}>{money(totales.total)}</p>
        </div>
      </div>
    </aside>
  )
}

export default function CotizadorTurismoView({ onVolver, cotizacionInicialId = null }) {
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
  const [correo, setCorreo] = useState('')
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

  useEffect(() => {
    if (!cotizacionInicialId || cargando) return undefined
    let cancelado = false
    const abrirInicial = async () => {
      try {
        const { data } = await api.get(`/cotizaciones-turismo/${cotizacionInicialId}`)
        if (cancelado) return
        setCotizacion(data)
        setDestino({
          slug: data.destino_slug,
          nombre: data.destino_nombre,
          duracion: data.destino_duracion,
          tarifas: {
            A: data.tarifa_a, B: data.tarifa_b, C: data.tarifa_c, E: data.tarifa_e, seguro_nino: data.tarifa_seguro_nino,
          },
        })
        setTipoCompra({ id: data.tipo_compra, nombre: data.tipo_compra_nombre })
        setTotalPersonas(data.total_personas)
        setCategorias({ pax_a: data.pax_a, pax_b: data.pax_b, pax_c: data.pax_c, pax_e: data.pax_e })
        setNinos(data.ninos_menores_4 || 0)
        setCliente(data.cliente)
        setPaso(4)
      } catch (e) {
        if (!cancelado) notify.apiError(e, 'No se pudo abrir la cotización')
      }
    }
    abrirInicial()
    return () => { cancelado = true }
  }, [cotizacionInicialId, cargando])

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
    if (paso === 3) return diferencia === 0 && totalPersonas > 0
    if (paso === 4) return Boolean(cliente.trim())
    return true
  }

  const generar = async () => {
    if (!cliente.trim()) {
      notify.error('Indica a nombre de quién se prepara la cotización')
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
      setDestino({ slug: data.destino_slug, nombre: data.destino_nombre, duracion: data.destino_duracion, tarifas: { A: data.tarifa_a, B: data.tarifa_b, C: data.tarifa_c, E: data.tarifa_e, seguro_nino: data.tarifa_seguro_nino } })
      setTipoCompra({ id: data.tipo_compra, nombre: data.tipo_compra_nombre })
      setTotalPersonas(data.total_personas)
      setCategorias({ pax_a: data.pax_a, pax_b: data.pax_b, pax_c: data.pax_c, pax_e: data.pax_e })
      setNinos(data.ninos_menores_4 || 0)
      setCliente(data.cliente)
      setPaso(4)
    } catch (e) {
      notify.apiError(e, 'No se pudo abrir la cotización')
    }
  }

  const resumenProps = { destino, tipoCompra, totalPersonas, capacidadBus, categorias, ninos, totales }

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#F8FAFC] pb-8 text-[#0F172A] lg:pb-6" data-testid="cotizador-turismo">
      <ExecutivePageHeader
        kicker="Cotizaciones / Plan Turístico"
        title="Cotizar Plan Turístico"
        maxWidthClass="max-w-6xl 2xl:max-w-7xl"
        actions={(
          <>
            <button
              type="button"
              onClick={onVolver}
              className="inline-flex items-center rounded-md border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold hover:bg-white/15"
            >
              ← Volver a Cotizaciones
            </button>
            <span className="inline-flex w-fit rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-bold text-emerald-100" data-testid="paso-indicador">
              Paso {paso} de 4
            </span>
          </>
        )}
      />

      <div className="relative z-10 mx-auto max-w-6xl 2xl:max-w-7xl px-3 sm:px-6 -mt-8 sm:-mt-10">
      <div className="mb-5 rounded-2xl border border-[#E5E7EB] bg-white px-3 py-3 shadow-sm sm:px-4" data-testid="stepper-turismo">
        <div className="flex items-center gap-2">
          {PASOS.map((p, idx) => (
            <div key={p.n} className="flex min-w-0 flex-1 items-center gap-2">
              <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                paso === p.n ? 'bg-[#1A6B3A] text-white' : paso > p.n ? 'bg-[#ECFDF5] text-[#166534]' : 'border border-[#E5E7EB] bg-white text-slate-400'
              }`}>
                {paso > p.n ? '✓' : p.n}
              </div>
              <span className={`hidden truncate text-xs font-semibold sm:inline ${paso >= p.n ? 'text-[#0F172A]' : 'text-slate-400'}`}>
                {p.titulo}
              </span>
              {idx < PASOS.length - 1 && <div className={`h-0.5 flex-1 ${paso > p.n ? 'bg-[#16A34A]' : 'bg-slate-200'}`} />}
            </div>
          ))}
        </div>
      </div>

      {cargando ? (
        <p className="rounded-2xl border border-[#E5E7EB] bg-white p-6 text-sm text-slate-500">Cargando destinos publicados…</p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(260px,0.9fr)] lg:items-stretch">
          <div className="flex min-h-0 min-w-0 flex-col lg:max-h-[calc(100dvh-19.5rem)]">
            <div className="mb-4 lg:hidden" data-testid="resumen-movil">
              <ResumenVivo {...resumenProps} compacto />
            </div>

            <div className="min-h-0 flex-1 lg:overflow-y-auto lg:overscroll-contain lg:pr-1">
              {paso === 1 && (
                <section data-testid="paso-destino">
                  <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    Tarifas provisionales de referencia web. La estructura queda lista para conectar la base oficial de Turismo.
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {destinos.map((d) => {
                      const seleccionado = destino?.id === d.id
                      return (
                        <button
                          key={d.id}
                          type="button"
                          data-testid={`destino-${d.slug}`}
                          onClick={() => setDestino(d)}
                          className={`min-w-0 overflow-hidden rounded-2xl border bg-white text-left shadow-sm transition ${
                            seleccionado ? 'border-[#16A34A] ring-2 ring-[#16A34A]/25' : 'border-[#E5E7EB] hover:border-[#16A34A]/50'
                          }`}
                        >
                          <div className="relative">
                            <FotoDestino slug={d.slug} nombre={d.nombre} className="h-28 w-full xl:h-36" />
                            <span className="absolute left-3 top-3 rounded-full bg-[#0F4C29]/90 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm">
                              {d.duracion}
                            </span>
                            {seleccionado && (
                              <span className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full bg-[#16A34A] text-sm font-bold text-white shadow">
                                ✓
                              </span>
                            )}
                          </div>
                          <div className="p-3">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#1A6B3A]">{d.tipo}</p>
                            <h2 className="mt-1 text-base font-bold">{d.nombre}</h2>
                            <p className="mt-1 line-clamp-2 text-sm text-slate-500">{d.descripcion}</p>
                            <p className="mt-2 text-lg font-extrabold tracking-tight text-[#0F4C29]">Desde {money(tarifaDesde(d))}</p>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </section>
              )}

              {paso === 2 && (
                <section data-testid="paso-cupo-bus">
                  <div className="grid gap-3 sm:grid-cols-2" data-testid="paso-tipo-compra">
                    {tipos.map((tipo) => (
                      <button
                        key={tipo.id}
                        type="button"
                        data-testid={`tipo-${tipo.id}`}
                        onClick={() => elegirTipo(tipo)}
                        className={`rounded-2xl border bg-white p-4 text-left shadow-sm ${
                          tipoCompra?.id === tipo.id ? 'border-[#16A34A] ring-2 ring-[#16A34A]/25' : 'border-[#E5E7EB]'
                        }`}
                      >
                        <h2 className="text-base font-bold">{tipo.nombre}</h2>
                        <p className="mt-1 text-sm text-slate-500">{tipo.descripcion}</p>
                        <p className="mt-2 text-sm font-semibold text-[#1A6B3A]">Sugerido: {tipo.capacidad_sugerida} personas</p>
                      </button>
                    ))}
                  </div>
                  <div className="mt-4 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
                    <label className="block text-sm">
                      <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Cantidad de personas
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
                  <div className="mt-4" data-testid="paso-asientos">
                    <BusSeatMap totalPersonas={totalPersonas} capacidadBus={capacidadBus} />
                  </div>
                </section>
              )}

              {paso === 3 && (
                <section data-testid="paso-categorias">
                  <div className="mb-3 rounded-xl border border-[#BBF7D0] bg-[#ECFDF5] px-3 py-2 text-sm font-semibold text-[#166534]" data-testid="contador-asignadas">
                    Asignadas {sumaCategorias(categorias)} / {totalPersonas}
                  </div>
                  <div className="mb-3 grid gap-3 sm:grid-cols-2">
                    <Contador label="Categoría A" value={categorias.pax_a} testId="cat-a" onChange={(v) => setCategorias((c) => ({ ...c, pax_a: v }))} />
                    <Contador label="Categoría B" value={categorias.pax_b} testId="cat-b" onChange={(v) => setCategorias((c) => ({ ...c, pax_b: v }))} />
                    <Contador label="Categoría C" value={categorias.pax_c} testId="cat-c" onChange={(v) => setCategorias((c) => ({ ...c, pax_c: v }))} />
                    <Contador label="Categoría E (Particulares)" value={categorias.pax_e} testId="cat-e" onChange={(v) => setCategorias((c) => ({ ...c, pax_e: v }))} />
                  </div>
                  <div className="mb-3 rounded-xl border border-[#E5E7EB] bg-white p-3 shadow-sm">
                    <Contador label="Niños menores de 4 años (solo seguro)" value={ninos} testId="ninos-seguro" onChange={setNinos} />
                  </div>
                  <div className={`rounded-xl px-3 py-2 text-sm ${diferencia === 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-orange-50 text-orange-800'}`} data-testid="validacion-categorias">
                    {diferencia === 0
                      ? `El reparto coincide con ${totalPersonas} personas.`
                      : diferencia > 0
                        ? `Faltan ${diferencia} personas por asignar.`
                        : `Sobran ${Math.abs(diferencia)} personas en el reparto.`}
                  </div>
                </section>
              )}

              {paso === 4 && (
                <section data-testid="paso-cotizacion">
                  <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-sm">
                        <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">A nombre de quién</span>
                        <input className={inputCls} data-testid="cliente-cotizacion" value={cliente} onChange={(e) => setCliente(e.target.value)} />
                      </label>
                      <label className="block text-sm">
                        <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Correo</span>
                        <input type="email" className={inputCls} data-testid="correo-cotizacion" value={correo} onChange={(e) => setCorreo(e.target.value)} />
                      </label>
                    </div>
                    {!cotizacion && (
                      <button
                        type="button"
                        data-testid="btn-generar-cotizacion"
                        disabled={!puedeSeguir() || guardando}
                        onClick={generar}
                        className="btn-primary mt-4"
                      >
                        Generar cotización
                      </button>
                    )}
                  </div>

                  {cotizacion && (
                    <div className="mt-4 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm sm:p-5" data-testid="tarjeta-cotizacion">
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
                        <button type="button" data-testid="btn-ver-pdf" onClick={() => abrirPdf()} className="btn-primary">
                          Ver PDF
                        </button>
                        <button type="button" data-testid="btn-descargar-pdf" onClick={() => descargarPdf()} className="btn-outline">
                          Descargar PDF
                        </button>
                        <button
                          type="button"
                          data-testid="btn-enviar-correo"
                          onClick={() => {
                            setEnvio({
                              nombre_destinatario: cotizacion.nombre_destinatario || cliente || cotizacion.cliente || '',
                              correo_destino: cotizacion.correo_destino || correo || '',
                            })
                            setModalCorreo(true)
                          }}
                          className="btn-secondary"
                        >
                          Enviar / Reenviar correo
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              )}
            </div>

            <div
              className="mt-4 flex w-full shrink-0 items-center justify-between gap-3 rounded-2xl border border-[#E5E7EB] bg-white p-3 shadow-sm"
              data-testid="nav-wizard"
            >
              <button
                type="button"
                onClick={() => setPaso((p) => Math.max(1, p - 1))}
                className="btn-secondary shrink-0"
                disabled={paso === 1}
              >
                ← Anterior
              </button>
              {paso < 4 ? (
                <button
                  type="button"
                  data-testid="btn-siguiente"
                  disabled={!puedeSeguir()}
                  onClick={() => setPaso((p) => p + 1)}
                  className="btn-primary shrink-0"
                >
                  Siguiente →
                </button>
              ) : (
                <span className="self-center text-right text-xs text-slate-500">Revisa el resumen y genera el PDF</span>
              )}
            </div>
          </div>

          <div className="hidden min-w-0 lg:block">
            <div className="lg:sticky lg:top-20">
              <ResumenVivo {...resumenProps} />
            </div>
          </div>
        </div>
      )}

      <section className="mt-8" data-testid="historial-turismo">
        <h2 className="mb-3 text-lg font-bold">Historial de cotizaciones turísticas</h2>
        <div className="space-y-2">
          {historial.map((item) => (
            <div key={item.id} className="flex flex-col gap-2 rounded-xl border border-[#E5E7EB] bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
              <button type="button" className="text-left" onClick={() => abrirHistorial(item)}>
                <p className="text-sm font-semibold">{item.numero} · {item.destino_nombre}</p>
                <p className="text-xs text-slate-500">{item.cliente} · {money(item.total)}</p>
              </button>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-secondary btn-sm" onClick={() => abrirPdf(item.id)}>Ver PDF</button>
                <button type="button" className="btn-secondary btn-sm" onClick={() => descargarPdf(item)}>Descargar</button>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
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
      </div>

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
              <div className="flex flex-col-reverse gap-2 border-t border-[#E5E7EB] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <button type="button" onClick={requestClose} className={BTN_CANCEL}>Cancelar</button>
                <button type="submit" className="btn-primary">Enviar / Registrar</button>
              </div>
            </form>
          )}
        </ModalOverlay>
      )}
    </div>
  )
}
