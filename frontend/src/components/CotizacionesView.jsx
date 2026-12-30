import { useCallback, useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import useAuth from '../hooks/useAuth'
import { useVistaPanelOpcional } from '../contexts/VistaPanelContext'
import { notify } from '../utils/notify'
import ModalOverlay from './ui/ModalOverlay'
import { BTN_CANCEL } from './ui/btnCancel'
import { SkeletonTable } from './ui/Skeleton'
import ExecutivePageHeader from './ui/ExecutivePageHeader'

const money = (n) => (n == null || n === '' ? '—' : `$ ${Number(n).toLocaleString('es-CO', { maximumFractionDigits: 0 })}`)
const moneyExact = (n) => (n == null ? '—' : `$ ${Number(n).toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`)

const ESTADOS = {
  por_cotizar: { label: 'Por cotizar', cls: 'bg-slate-100 text-slate-700' },
  cotizando: { label: 'Cotizando', cls: 'bg-sky-50 text-sky-700' },
  en_vobo: { label: 'En VoBo', cls: 'bg-blue-50 text-blue-700' },
  por_corregir: { label: 'Por corregir', cls: 'bg-orange-50 text-orange-700' },
  aprobada: { label: 'Aprobada', cls: 'bg-emerald-50 text-emerald-800' },
}

const TABS = [
  { id: 'todas', label: 'Todas' },
  { id: 'por_cotizar', label: 'Por cotizar' },
  { id: 'en_vobo', label: 'En VoBo' },
  { id: 'por_corregir', label: 'Por corregir' },
  { id: 'aprobada', label: 'Aprobadas' },
]

function Badge({ estado }) {
  const cfg = ESTADOS[estado] || { label: estado, cls: 'bg-slate-100 text-slate-600' }
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${cfg.cls}`}>{cfg.label}</span>
}

function fechaCorta(iso) {
  if (!iso) return 'Pendiente'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })
}

function Stepper({ pasos, motivo }) {
  if (!pasos?.length) return null
  return (
    <div className="rounded-2xl border border-[#E5E7EB] bg-white px-3 py-3 sm:px-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {pasos.map((paso, idx) => {
          const done = paso.estado === 'completado'
          const active = paso.estado === 'activo'
          const fix = paso.estado === 'por_corregir'
          return (
            <div key={paso.clave} className="flex min-w-0 flex-1 items-center gap-2">
              <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                done ? 'bg-[#1A6B3A] text-white' : active ? 'border-2 border-[#1A6B3A] text-[#1A6B3A]' : fix ? 'border-2 border-orange-500 text-orange-600' : 'bg-slate-100 text-slate-400'
              }`}>
                {done ? '✓' : paso.n}
              </div>
              <div className="min-w-0">
                <p className={`truncate text-sm font-semibold ${done || active ? 'text-[#0F172A]' : 'text-slate-400'}`}>{paso.titulo}</p>
                <p className="truncate text-[11px] text-slate-500">
                  {paso.responsable || 'Pendiente'}{paso.fecha ? ` · ${fechaCorta(paso.fecha)}` : ''}
                </p>
              </div>
              {idx < pasos.length - 1 && <div className={`mx-1 hidden h-0.5 flex-1 sm:block ${done ? 'bg-[#1A6B3A]' : 'bg-slate-200'}`} />}
            </div>
          )
        })}
      </div>
      {motivo && (
        <p className="mt-3 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-800">
          Por corregir: {motivo}
        </p>
      )}
    </div>
  )
}

function Campo({ label, children }) {
  return (
    <label className="block min-w-0 text-sm">
      <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</span>
      {children}
    </label>
  )
}

const inputCls = 'box-border w-full min-w-0 max-w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#1A6B3A]'

function CerrarModalBtn({ onClick, label = 'Cerrar' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="shrink-0 rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
    >
      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
      </svg>
    </button>
  )
}

export default function CotizacionesView({ cotizacionInicialId = null, busquedaInicial = '', onVolver } = {}) {
  const { user } = useAuth()
  const panel = useVistaPanelOpcional()
  const interno = Boolean(
    user?.is_admin || user?.is_super_admin || user?.is_cotizador
    || user?.cargo === 'Cotizaciones Recreación',
  )
  const jefatura = Boolean(user?.is_admin || user?.is_super_admin)

  const [lista, setLista] = useState({ items: [], total: 0, por_estado: {}, por_linea: {}, aprobadas_valor: 0, en_vobo: 0 })
  const [estado, setEstado] = useState(() => panel?.estado.estado || 'todas')
  const [linea, setLinea] = useState(() => panel?.estado.linea || 'todas')
  const [q, setQ] = useState(busquedaInicial || '')
  const [selId, setSelId] = useState(cotizacionInicialId || null)
  const [detalle, setDetalle] = useState(null)
  const [vista, setVista] = useState(interno ? 'pyg' : 'final')
  const [cargando, setCargando] = useState(true)
  const [modalNueva, setModalNueva] = useState(false)
  const [modalCorregir, setModalCorregir] = useState(false)
  const [modalCatalogo, setModalCatalogo] = useState(false)
  const [modalStaff, setModalStaff] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [catalogo, setCatalogo] = useState([])
  const [itemsEdit, setItemsEdit] = useState([])
  const [turismoMeta, setTurismoMeta] = useState({ pax_a: 0, pax_b: 0, pax_c: 0, pax_d: 0 })
  const [form, setForm] = useState({
    empresa: '', linea: 'eventos', tipo_evento: '', fecha_tentativa: '', lugar: '', ciudad: 'Ibagué', pax: 50, requerimientos: '',
  })
  const [staff, setStaff] = useState({ recreadores: 4, jornadas: 1, taxis_ida_vuelta: 4, almuerzos: 4, seguros: 4 })

  const cargarLista = useCallback(async () => {
    setCargando(true)
    try {
      const { data } = await api.get('/cotizaciones-eventos/', {
        params: { estado: estado === 'todas' ? undefined : estado, linea: linea === 'todas' ? undefined : linea, q: q || undefined },
      })
      setLista(data)
      if (cotizacionInicialId) setSelId(cotizacionInicialId)
      else if (!selId && data.items?.[0]) setSelId(data.items[0].id)
    } catch (e) {
      notify.apiError(e, 'No se pudieron cargar las cotizaciones')
    } finally {
      setCargando(false)
    }
  }, [estado, linea, q, selId, cotizacionInicialId])

  const cargarDetalle = useCallback(async (id) => {
    if (!id) { setDetalle(null); return }
    try {
      const { data } = await api.get(`/cotizaciones-eventos/${id}`)
      setDetalle(data)
      setItemsEdit((data.pyg?.items || []).map((it) => ({ ...it })))
      setTurismoMeta({
        pax_a: data.pyg?.pax_a || 0, pax_b: data.pyg?.pax_b || 0,
        pax_c: data.pyg?.pax_c || 0, pax_d: data.pyg?.pax_d || 0,
      })
      setVista(interno ? 'pyg' : 'final')
    } catch (e) {
      notify.apiError(e, 'No se pudo abrir la cotización')
    }
  }, [interno])

  useEffect(() => { cargarLista() }, [estado, linea]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!panel || panel.tab !== 'cotizaciones') return
    setEstado(panel.estado.estado || 'todas')
    setLinea(panel.estado.linea || 'todas')
  }, [panel, panel?.tab, panel?.estado.estado, panel?.estado.linea])

  const elegirEstado = (siguiente) => {
    setEstado(siguiente)
    panel?.navegar({ vista: 'cotizaciones', estado: siguiente, linea })
  }

  const elegirLinea = (siguiente) => {
    setLinea(siguiente)
    panel?.navegar({ vista: 'cotizaciones', estado, linea: siguiente })
  }
  useEffect(() => { cargarDetalle(selId) }, [selId, cargarDetalle])

  const seleccionada = useMemo(
    () => lista.items.find((i) => i.id === selId) || detalle,
    [lista.items, selId, detalle],
  )

  const crear = async (e) => {
    e.preventDefault()
    try {
      const { data } = await api.post('/cotizaciones-eventos/', { ...form, pax: Number(form.pax) })
      notify.success(`Solicitud radicada ${data.radicado}`)
      setModalNueva(false)
      setSelId(data.id)
      await cargarLista()
    } catch (err) {
      notify.apiError(err, 'No se pudo radicar la solicitud')
    }
  }

  const guardarPyg = async () => {
    try {
      const payload = {
        items: itemsEdit.map((it) => ({
          concepto: it.concepto, proveedor: it.proveedor, cantidad: Number(it.cantidad),
          valor_unitario: Number(it.valor_unitario), politica_pct: it.politica_pct == null ? undefined : Number(it.politica_pct),
          regimen_iva: it.regimen_iva || 'exento', es_recreador: Boolean(it.es_recreador), rubro_id: it.rubro_id,
        })),
        pax: detalle.pax,
        ...turismoMeta,
      }
      const { data } = await api.put(`/cotizaciones-eventos/${detalle.id}/pyg`, payload)
      setDetalle(data)
      notify.success('P&G actualizado')
      await cargarLista()
    } catch (err) {
      notify.apiError(err, 'No se pudo guardar el P&G')
    }
  }

  const enviarVobo = async () => {
    try {
      if (interno && ['por_cotizar', 'cotizando', 'por_corregir'].includes(detalle.estado)) await guardarPyg()
      const { data } = await api.post(`/cotizaciones-eventos/${detalle.id}/enviar-vobo`)
      setDetalle(data)
      notify.success('Enviada a VoBo de Jefatura')
      await cargarLista()
    } catch (err) {
      notify.apiError(err, 'No se pudo enviar a VoBo')
    }
  }

  const aprobar = async () => {
    try {
      const { data } = await api.post(`/cotizaciones-eventos/${detalle.id}/aprobar`)
      setDetalle(data)
      notify.success('Cotización aprobada y publicada al Promotor')
      await cargarLista()
    } catch (err) {
      notify.apiError(err, 'No se pudo aprobar')
    }
  }

  const corregir = async (e) => {
    e.preventDefault()
    try {
      const { data } = await api.post(`/cotizaciones-eventos/${detalle.id}/corregir`, { motivo })
      setDetalle(data)
      setModalCorregir(false)
      setMotivo('')
      notify.success('Devuelta al cotizador')
      await cargarLista()
    } catch (err) {
      notify.apiError(err, 'No se pudo devolver')
    }
  }

  const descargarPdf = async () => {
    try {
      const res = await api.get(`/cotizaciones-eventos/${detalle.id}/pdf`, { responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = `${detalle.radicado}.pdf`
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      notify.apiError(err, 'No se pudo descargar el PDF')
    }
  }

  const abrirCatalogo = async () => {
    try {
      const { data } = await api.get('/cotizaciones-eventos/catalogo', { params: { linea: detalle?.linea } })
      setCatalogo(data)
      setModalCatalogo(true)
    } catch (err) {
      notify.apiError(err, 'No se pudo cargar el catálogo')
    }
  }

  const agregarRubro = (rubro) => {
    setItemsEdit((prev) => [...prev, {
      concepto: rubro.nombre, proveedor: rubro.proveedor_sugerido, cantidad: detalle?.pax || 1,
      valor_unitario: rubro.valor_unitario, politica_pct: detalle?.linea === 'turismo' ? 0 : (rubro.politica_pct ?? 10),
      regimen_iva: rubro.regimen_iva, rubro_id: rubro.id,
    }])
    setModalCatalogo(false)
  }

  const calcularStaff = async () => {
    try {
      const { data } = await api.post('/cotizaciones-eventos/calcular-recreadores', staff)
      const jornada = data.detalle.find((d) => d.concepto === 'Jornada recreador')
      if (jornada) {
        setItemsEdit((prev) => [...prev, {
          concepto: 'Jornada recreadores', proveedor: 'Comfenalco - Recreación',
          cantidad: jornada.cantidad, valor_unitario: jornada.valor_unitario,
          politica_pct: detalle?.linea === 'turismo' ? 0 : 10, regimen_iva: 'incluido', es_recreador: true,
        }])
      }
      setModalStaff(false)
      notify.success(`Staff calculado: ${money(data.total)}`)
    } catch (err) {
      notify.apiError(err, 'No se pudo calcular el staff')
    }
  }

  const editable = interno && detalle && ['por_cotizar', 'cotizando', 'por_corregir'].includes(detalle.estado)
  const pyg = detalle?.pyg
  const final = detalle?.cotizacion_final

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#F8FAFC] text-[#0F172A] pb-28">
      <ExecutivePageHeader
        title="Cotizaciones"
        subtitle={`${lista.total} cotizaciones${interno && lista.aprobadas_valor ? ` · ${money(lista.aprobadas_valor)} aprobadas` : ''}${interno && lista.en_vobo ? ` · ${lista.en_vobo} esperan tu VoBo` : ''}`}
        maxWidthClass="max-w-6xl 2xl:max-w-7xl"
        actions={(
          <>
            {onVolver && (
              <button
                type="button"
                onClick={onVolver}
                className="inline-flex items-center rounded-md border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold hover:bg-white/15"
              >
                ← Volver a Cotizaciones
              </button>
            )}
            <button onClick={() => setModalNueva(true)} className="rounded-lg bg-[#1A6B3A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#14532D]">
              + Nueva cotización
            </button>
          </>
        )}
      />

      <div className="relative z-10 mx-auto max-w-6xl 2xl:max-w-7xl px-3 sm:px-6 -mt-8 sm:-mt-10">
      <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1 border-b border-[#E5E7EB]">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => elegirEstado(tab.id)}
              className={`px-3 py-2 text-sm font-semibold ${estado === tab.id ? 'border-b-2 border-[#1A6B3A] text-[#1A6B3A]' : 'text-slate-500'}`}
            >
              {tab.label} {tab.id === 'todas' ? lista.total : (lista.por_estado?.[tab.id] ?? '')}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {['todas', 'eventos', 'turismo'].map((id) => (
            <button
              key={id}
              onClick={() => elegirLinea(id)}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${linea === id ? 'bg-[#1A6B3A] text-white' : 'border border-[#E5E7EB] bg-white text-slate-600'}`}
            >
              {id === 'todas' ? 'Todas' : id === 'eventos' ? `Eventos ${lista.por_linea?.eventos || 0}` : `Turismo ${lista.por_linea?.turismo || 0}`}
            </button>
          ))}
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && cargarLista()}
            placeholder="Buscar radicado o empresa"
            className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-sm sm:w-56"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
        {cargando ? <div className="p-4"><SkeletonTable rows={6} /></div> : (
          <>
            <div className="hidden md:block overflow-x-auto" data-testid="cotizaciones-table">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Radicado</th>
                    <th className="px-4 py-3">Empresa / evento</th>
                    <th className="px-4 py-3">Línea</th>
                    <th className="px-4 py-3">Promotor</th>
                    <th className="px-4 py-3">PAX</th>
                    <th className="px-4 py-3">Total</th>
                    <th className="px-4 py-3">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {lista.items.map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => setSelId(row.id)}
                      className={`cursor-pointer border-t border-[#E5E7EB] ${selId === row.id ? 'bg-emerald-50/70' : 'hover:bg-slate-50'}`}
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-semibold">{row.radicado}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold">{row.empresa}</p>
                        <p className="text-xs text-slate-500">{row.tipo_evento}</p>
                      </td>
                      <td className="px-4 py-3 capitalize">{row.linea}</td>
                      <td className="px-4 py-3">{row.promotor_nombre}</td>
                      <td className="px-4 py-3">{row.pax}</td>
                      <td className="px-4 py-3 font-semibold">{money(row.total)}</td>
                      <td className="px-4 py-3"><Badge estado={row.estado} /></td>
                    </tr>
                  ))}
                  {!lista.items.length && (
                    <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-400">No hay cotizaciones con este filtro</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="md:hidden p-3 space-y-2.5 bg-[#F8FAFC]" data-testid="cotizaciones-cards">
              {lista.items.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => setSelId(row.id)}
                  className={`w-full text-left rounded-xl border bg-white p-3 cursor-pointer shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${
                    selId === row.id ? 'border-[#1A6B3A] ring-1 ring-[#1A6B3A]/20' : 'border-[#E5E7EB]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-[#1A6B3A]">{row.radicado}</p>
                    <Badge estado={row.estado} />
                  </div>
                  <p className="mt-1 text-sm font-semibold text-[#0F172A] break-words">{row.empresa}</p>
                  <p className="text-xs text-slate-500 break-words">{row.tipo_evento}</p>
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                    <span className="capitalize text-slate-600">{row.linea}</span>
                    <span className="font-semibold text-[#0F172A]">{money(row.total)}</span>
                  </div>
                </button>
              ))}
              {!lista.items.length && (
                <p className="px-2 py-10 text-center text-sm text-slate-400">No hay cotizaciones con este filtro</p>
              )}
            </div>
          </>
        )}
      </div>

      {detalle && (
        <section className="mt-4 space-y-3">
          <Stepper pasos={detalle.stepper} motivo={detalle.estado === 'por_corregir' ? detalle.motivo_correccion : null} />

          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
            <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500">{detalle.radicado} · v{detalle.version}</p>
                <h2 className="text-lg font-bold">{detalle.empresa} · {detalle.tipo_evento} · {detalle.pax} PAX</h2>
              </div>
              {interno && (
                <div className="flex flex-wrap rounded-full border border-[#E5E7EB] bg-slate-50 p-1 text-xs font-semibold sm:mr-24">
                  <button onClick={() => setVista('pyg')} className={`rounded-full px-3 py-1.5 ${vista === 'pyg' ? 'bg-white text-[#1A6B3A] shadow-sm' : 'text-slate-500'}`}>
                    P&G Interno
                  </button>
                  <button onClick={() => setVista('final')} className={`rounded-full px-3 py-1.5 ${vista === 'final' ? 'bg-white text-[#1A6B3A] shadow-sm' : 'text-slate-500'}`}>
                    Cotización Final Promotor
                  </button>
                </div>
              )}
            </div>

            {interno && vista === 'pyg' && detalle.linea === 'eventos' && (
              <div className="grid gap-4 xl:grid-cols-[1fr_260px]">
                <div className="overflow-x-auto">
                  <table className="min-w-[720px] w-full text-sm">
                    <thead className="text-[11px] uppercase text-slate-500">
                      <tr>
                        <th className="py-2 text-left">Rubro</th>
                        <th className="py-2 text-left">Proveedor</th>
                        <th className="py-2">Cant.</th>
                        <th className="py-2">V. unit.</th>
                        <th className="py-2">Pol.</th>
                        <th className="py-2">IVA</th>
                        <th className="py-2 text-right">Total neto</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(editable ? itemsEdit : (pyg?.items || [])).map((it, idx) => (
                        <tr key={idx} className="border-t border-[#E5E7EB]">
                          <td className="py-2 pr-2">
                            {editable ? <input className={inputCls} value={it.concepto} onChange={(e) => setItemsEdit((p) => p.map((x, i) => i === idx ? { ...x, concepto: e.target.value } : x))} /> : it.concepto}
                          </td>
                          <td className="py-2 pr-2 text-slate-500">
                            {editable ? <input className={inputCls} value={it.proveedor || ''} onChange={(e) => setItemsEdit((p) => p.map((x, i) => i === idx ? { ...x, proveedor: e.target.value } : x))} /> : it.proveedor}
                          </td>
                          <td className="py-2">
                            {editable ? <input className={`${inputCls} w-20`} type="number" value={it.cantidad} onChange={(e) => setItemsEdit((p) => p.map((x, i) => i === idx ? { ...x, cantidad: e.target.value } : x))} /> : it.cantidad}
                          </td>
                          <td className="py-2">
                            {editable ? <input className={`${inputCls} w-28`} type="number" value={it.valor_unitario} onChange={(e) => setItemsEdit((p) => p.map((x, i) => i === idx ? { ...x, valor_unitario: e.target.value } : x))} /> : money(it.valor_unitario)}
                          </td>
                          <td className="py-2">
                            {editable ? <input className={`${inputCls} w-16`} type="number" value={it.politica_pct} onChange={(e) => setItemsEdit((p) => p.map((x, i) => i === idx ? { ...x, politica_pct: e.target.value } : x))} /> : `${it.politica_pct}%`}
                          </td>
                          <td className="py-2">
                            {editable ? (
                              <select className={inputCls} value={it.regimen_iva} onChange={(e) => setItemsEdit((p) => p.map((x, i) => i === idx ? { ...x, regimen_iva: e.target.value } : x))}>
                                <option value="19">19%</option>
                                <option value="5">5%</option>
                                <option value="exento">Exento</option>
                                <option value="incluido">IVA incl.</option>
                              </select>
                            ) : (it.regimen_iva === 'exento' ? 'Exento' : it.regimen_iva === 'incluido' ? 'IVA incl.' : `${it.regimen_iva}%`)}
                          </td>
                          <td className="py-2 text-right font-semibold">{moneyExact(it.total_neto)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {editable && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button onClick={abrirCatalogo} className="rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-sm">Catálogo</button>
                      <button onClick={() => setItemsEdit((p) => [...p, { concepto: '', proveedor: '', cantidad: 1, valor_unitario: 0, politica_pct: 10, regimen_iva: '19' }])} className="rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-sm">Rubro libre</button>
                      <button onClick={() => setModalStaff(true)} className="rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-sm">Apoyo logístico / recreadores</button>
                      <button onClick={guardarPyg} className="rounded-lg bg-[#1A6B3A] px-3 py-1.5 text-sm font-semibold text-white">Guardar P&G</button>
                    </div>
                  )}
                </div>
                <aside className="rounded-xl bg-slate-50 p-4 text-sm">
                  <p className="flex justify-between"><span>Base gravada</span><b>{moneyExact(pyg?.base_gravada)}</b></p>
                  <p className="mt-1 flex justify-between"><span>Base exenta</span><b>{moneyExact(pyg?.base_exenta)}</b></p>
                  <p className="mt-1 flex justify-between"><span>IVA</span><b>{moneyExact(pyg?.iva_total)}</b></p>
                  <p className="mt-3 text-xs uppercase text-slate-500">Total a pagar</p>
                  <p className="text-2xl font-bold text-[#1A6B3A]">{moneyExact(pyg?.total_pagar)}</p>
                  <p className="text-xs text-slate-500">Valor por PAX {moneyExact(pyg?.valor_pax)}</p>
                  <p className="mt-3 rounded-lg bg-emerald-50 px-2 py-1 text-xs text-emerald-800">Política total {moneyExact(pyg?.politica_total)}</p>
                </aside>
              </div>
            )}

            {interno && vista === 'pyg' && detalle.linea === 'turismo' && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-[#E5E7EB] p-3"><p className="text-xs text-slate-500">Ventas</p><p className="text-xl font-bold">{money(pyg?.ventas_totales)}</p></div>
                  <div className="rounded-xl border border-[#E5E7EB] p-3"><p className="text-xs text-slate-500">Costos</p><p className="text-xl font-bold">{money(pyg?.costos_totales)}</p></div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3"><p className="text-xs text-emerald-700">Subsidio</p><p className="text-xl font-bold text-emerald-800">{money(pyg?.subsidio)}</p><p className="text-xs">{pyg?.subsidio_pct}% del costo</p></div>
                </div>
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Costos de ventas por proveedor</p>
                  <div className="overflow-x-auto">
                    <table className="min-w-[560px] w-full text-sm">
                      <tbody>
                        {(editable ? itemsEdit : (pyg?.items || [])).map((it, idx) => (
                          <tr key={idx} className="border-t border-[#E5E7EB]">
                            <td className="py-2">{editable ? <input className={inputCls} value={it.concepto} onChange={(e) => setItemsEdit((p) => p.map((x, i) => i === idx ? { ...x, concepto: e.target.value } : x))} /> : it.concepto}</td>
                            <td className="py-2 text-slate-500">{it.proveedor}</td>
                            <td className="py-2">{editable ? <input className={`${inputCls} w-20`} type="number" value={it.cantidad} onChange={(e) => setItemsEdit((p) => p.map((x, i) => i === idx ? { ...x, cantidad: e.target.value } : x))} /> : it.cantidad}</td>
                            <td className="py-2">{editable ? <input className={`${inputCls} w-28`} type="number" value={it.valor_unitario} onChange={(e) => setItemsEdit((p) => p.map((x, i) => i === idx ? { ...x, valor_unitario: e.target.value } : x))} /> : money(it.valor_unitario)}</td>
                            <td className="py-2 text-right font-semibold">{money(Number(it.cantidad) * Number(it.valor_unitario))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Matriz automática por categoría</p>
                  {editable && (
                    <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {['a', 'b', 'c', 'd'].map((c) => (
                        <Campo key={c} label={`PAX Cat. ${c.toUpperCase()}`}>
                          <input className={inputCls} type="number" value={turismoMeta[`pax_${c}`]} onChange={(e) => setTurismoMeta((m) => ({ ...m, [`pax_${c}`]: Number(e.target.value) }))} />
                        </Campo>
                      ))}
                    </div>
                  )}
                  <div className="grid gap-2 sm:grid-cols-4">
                    {(pyg?.matriz || []).map((m) => (
                      <div key={m.categoria} className="rounded-xl border border-[#E5E7EB] p-3">
                        <p className="text-xs font-bold">Cat. {m.categoria} {m.factor_pct > 0 ? `+${m.factor_pct}%` : `${m.factor_pct}%`}</p>
                        <p className="text-lg font-bold">{money(m.tarifa)}</p>
                        <p className="text-xs text-slate-500">{m.pax} PAX · {money(m.recaudo)}</p>
                      </div>
                    ))}
                  </div>
                </div>
                {editable && (
                  <div className="flex flex-wrap gap-2">
                    <button onClick={abrirCatalogo} className="rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-sm">Catálogo</button>
                    <button onClick={() => setItemsEdit((p) => [...p, { concepto: '', proveedor: '', cantidad: detalle.pax, valor_unitario: 0, regimen_iva: 'exento' }])} className="rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-sm">Costo libre</button>
                    <button onClick={guardarPyg} className="rounded-lg bg-[#1A6B3A] px-3 py-1.5 text-sm font-semibold text-white">Guardar costeo</button>
                  </div>
                )}
              </div>
            )}

            {(!interno || vista === 'final') && (
              <div>
                {!final && (
                  <p className="rounded-xl bg-slate-50 px-4 py-6 text-sm text-slate-600">
                    {detalle.mensaje_estado || 'La cotización final se publica cuando Jefatura aprueba.'}
                  </p>
                )}
                {final && detalle.linea === 'eventos' && (
                  <div className="overflow-x-auto">
                    <table className="min-w-[520px] w-full text-sm">
                      <thead className="text-[11px] uppercase text-slate-500">
                        <tr><th className="py-2 text-left">Concepto</th><th>Cant.</th><th>Valor unitario</th><th>IVA</th><th className="text-right">Total</th></tr>
                      </thead>
                      <tbody>
                        {final.items.map((it, idx) => (
                          <tr key={idx} className="border-t border-[#E5E7EB]">
                            <td className="py-2">{it.concepto}</td>
                            <td className="py-2 text-center">{it.cantidad}</td>
                            <td className="py-2 text-center">{money(it.valor_unitario)}</td>
                            <td className="py-2 text-center">{money(it.iva)}</td>
                            <td className="py-2 text-right font-semibold">{money(it.total)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="mt-3 text-right text-xl font-bold text-[#1A6B3A]">{money(final.total)}</p>
                    <p className="text-right text-xs text-slate-500">Valor por PAX {money(final.valor_pax)}</p>
                  </div>
                )}
                {final && detalle.linea === 'turismo' && (
                  <div>
                    <div className="grid gap-2 sm:grid-cols-4">
                      {final.tarifas.map((t) => (
                        <div key={t.categoria} className="rounded-xl border border-[#E5E7EB] p-3">
                          <p className="text-xs font-bold">Categoría {t.categoria}</p>
                          <p className="text-lg font-bold">{money(t.tarifa)}</p>
                          <p className="text-xs text-slate-500">{t.pax} PAX</p>
                        </div>
                      ))}
                    </div>
                    {final.incluye && <p className="mt-3 text-sm text-slate-600"><b>Incluye:</b> {final.incluye}</p>}
                    <p className="mt-3 text-right text-xl font-bold text-[#1A6B3A]">{money(final.total)}</p>
                  </div>
                )}
                {final?.condiciones && (
                  <ul className="mt-4 list-disc space-y-1 pl-5 text-xs text-slate-500">
                    {final.condiciones.map((c) => <li key={c}>{c}</li>)}
                  </ul>
                )}
              </div>
            )}

            <div className="mt-4 flex flex-wrap justify-end gap-2">
              {(detalle.estado === 'aprobada' || (interno && detalle.items !== undefined) || final) && (interno || detalle.estado === 'aprobada') && (
                <button onClick={descargarPdf} className="rounded-lg border border-[#1A6B3A] px-4 py-2 text-sm font-semibold text-[#1A6B3A]">
                  Descargar PDF limpio
                </button>
              )}
              {interno && ['cotizando', 'por_corregir', 'por_cotizar'].includes(detalle.estado) && (
                <button onClick={enviarVobo} className="rounded-lg bg-[#1A6B3A] px-4 py-2 text-sm font-semibold text-white">Enviar a VoBo</button>
              )}
              {jefatura && detalle.estado === 'en_vobo' && (
                <>
                  <button onClick={() => setModalCorregir(true)} className="rounded-lg border border-orange-300 px-4 py-2 text-sm font-semibold text-orange-700">Enviar a corregir</button>
                  <button onClick={aprobar} className="rounded-lg bg-[#1A6B3A] px-4 py-2 text-sm font-semibold text-white">Aprobar y publicar</button>
                </>
              )}
            </div>
          </div>
        </section>
      )}
      </div>

      {modalNueva && (
        <ModalOverlay onClose={() => setModalNueva(false)} labelledBy="nueva-cotizacion">
          {({ requestClose }) => (
          <form
            onSubmit={crear}
            data-testid="modal-nueva-cotizacion"
            className="modal-card modal-panel max-w-lg rounded-2xl bg-white shadow-xl overflow-x-hidden"
          >
            <div className="modal-card-header flex items-start justify-between gap-3 border-b border-[#E5E7EB] px-4 py-3 sm:px-6 sm:py-4">
              <h3 id="nueva-cotizacion" className="min-w-0 text-lg font-bold leading-snug">Nueva solicitud de cotización</h3>
              <CerrarModalBtn onClick={requestClose} />
            </div>
            <div className="modal-card-body py-4">
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                <Campo label="Empresa"><input required className={inputCls} value={form.empresa} onChange={(e) => setForm({ ...form, empresa: e.target.value })} /></Campo>
                <Campo label="Línea">
                  <select className={inputCls} value={form.linea} onChange={(e) => setForm({ ...form, linea: e.target.value })}>
                    <option value="eventos">Eventos & Servicios</option>
                    <option value="turismo">Turismo & Pasadías</option>
                  </select>
                </Campo>
                <Campo label="Tipo de evento / destino"><input className={inputCls} value={form.tipo_evento} onChange={(e) => setForm({ ...form, tipo_evento: e.target.value })} /></Campo>
                <Campo label="Fecha tentativa"><input type="date" data-testid="fecha-tentativa" className={inputCls} value={form.fecha_tentativa} onChange={(e) => setForm({ ...form, fecha_tentativa: e.target.value })} /></Campo>
                <Campo label="Lugar"><input className={inputCls} value={form.lugar} onChange={(e) => setForm({ ...form, lugar: e.target.value })} /></Campo>
                <Campo label="Ciudad"><input className={inputCls} value={form.ciudad} onChange={(e) => setForm({ ...form, ciudad: e.target.value })} /></Campo>
                <Campo label="PAX"><input type="number" min="1" className={inputCls} value={form.pax} onChange={(e) => setForm({ ...form, pax: e.target.value })} /></Campo>
              </div>
              <div className="mt-3 min-w-0">
                <Campo label="Requerimientos"><textarea className={inputCls} rows={3} value={form.requerimientos} onChange={(e) => setForm({ ...form, requerimientos: e.target.value })} /></Campo>
              </div>
            </div>
            <div className="modal-card-footer flex flex-col-reverse gap-2 border-t border-[#E5E7EB] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <button type="button" onClick={requestClose} className={BTN_CANCEL}>Cancelar</button>
              <button type="submit" className="rounded-lg bg-[#1A6B3A] px-3 py-2 text-sm font-semibold text-white">Radicar</button>
            </div>
          </form>
          )}
        </ModalOverlay>
      )}

      {modalCorregir && (
        <ModalOverlay onClose={() => setModalCorregir(false)} labelledBy="corregir-cotizacion">
          {({ requestClose }) => (
          <form onSubmit={corregir} className="modal-card max-w-md rounded-2xl bg-white shadow-xl">
            <div className="modal-card-header flex items-start justify-between gap-3 border-b border-[#E5E7EB] px-4 py-3 sm:px-6 sm:py-4">
              <h3 id="corregir-cotizacion" className="min-w-0 text-lg font-bold leading-snug">Enviar a corregir</h3>
              <CerrarModalBtn onClick={requestClose} />
            </div>
            <div className="modal-card-body py-4">
              <Campo label="Motivo obligatorio">
                <textarea required className={inputCls} rows={4} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
              </Campo>
            </div>
            <div className="modal-card-footer flex flex-col-reverse gap-2 border-t border-[#E5E7EB] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <button type="button" onClick={requestClose} className={BTN_CANCEL}>Cancelar</button>
              <button type="submit" className="rounded-lg bg-orange-600 px-3 py-2 text-sm font-semibold text-white">Devolver</button>
            </div>
          </form>
          )}
        </ModalOverlay>
      )}

      {modalCatalogo && (
        <ModalOverlay onClose={() => setModalCatalogo(false)} labelledBy="catalogo-rubros">
          {({ requestClose }) => (
          <div className="modal-card max-w-lg rounded-2xl bg-white shadow-xl">
            <div className="modal-card-header flex items-start justify-between gap-3 border-b border-[#E5E7EB] px-4 py-3 sm:px-6 sm:py-4">
              <h3 id="catalogo-rubros" className="min-w-0 text-lg font-bold leading-snug">Catálogo maestro</h3>
              <CerrarModalBtn onClick={requestClose} />
            </div>
            <div className="modal-card-body py-2">
              <div className="divide-y">
                {catalogo.map((r) => (
                  <button key={r.id} onClick={() => agregarRubro(r)} className="flex w-full min-w-0 items-center justify-between gap-3 py-2 text-left text-sm hover:bg-slate-50">
                    <span className="min-w-0"><b>{r.nombre}</b><span className="block text-xs text-slate-500">{r.categoria} · {r.proveedor_sugerido}</span></span>
                    <span className="shrink-0">{money(r.valor_unitario)}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
          )}
        </ModalOverlay>
      )}

      {modalStaff && (
        <ModalOverlay onClose={() => setModalStaff(false)} labelledBy="staff-recreadores">
          {({ requestClose }) => (
          <div className="modal-card max-w-md rounded-2xl bg-white shadow-xl">
            <div className="modal-card-header flex items-start justify-between gap-3 border-b border-[#E5E7EB] px-4 py-3 sm:px-6 sm:py-4">
              <h3 id="staff-recreadores" className="min-w-0 text-lg font-bold leading-snug">Apoyo logístico / recreadores</h3>
              <CerrarModalBtn onClick={requestClose} />
            </div>
            <div className="modal-card-body py-4">
              <div className="grid min-w-0 grid-cols-2 gap-2">
                {Object.entries(staff).map(([k, v]) => (
                  <Campo key={k} label={k.replaceAll('_', ' ')}>
                    <input type="number" className={inputCls} value={v} onChange={(e) => setStaff({ ...staff, [k]: Number(e.target.value) })} />
                  </Campo>
                ))}
              </div>
            </div>
            <div className="modal-card-footer flex flex-col-reverse gap-2 border-t border-[#E5E7EB] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <button type="button" onClick={requestClose} className={BTN_CANCEL}>Cancelar</button>
              <button type="button" onClick={calcularStaff} className="rounded-lg bg-[#1A6B3A] px-3 py-2 text-sm font-semibold text-white">Inyectar jornada</button>
            </div>
          </div>
          )}
        </ModalOverlay>
      )}
    </div>
  )
}
