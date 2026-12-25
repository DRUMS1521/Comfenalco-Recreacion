import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  DIAS_SEMANA_LD,
  MESES_ES,
  aplicarClicDia,
  atajoEsteMes,
  atajoHoy,
  atajoUltimos7,
  celdasMes,
  diaEnRango,
  etiquetaRango,
  hoyBogota,
  ordenarRango,
  parseYmdLocal,
} from './rangoFechas'

function mesInicial(desde, hasta) {
  const base = parseYmdLocal(desde || hasta || hoyBogota()) || new Date()
  return { anio: base.getFullYear(), mes: base.getMonth() }
}

export default function CalendarioRangoPopover({
  fechaDesde = '',
  fechaHasta = '',
  onAplicar,
}) {
  const [abierto, setAbierto] = useState(false)
  const [mesVista, setMesVista] = useState(() => mesInicial(fechaDesde, fechaHasta))
  const [borrador, setBorrador] = useState({
    desde: fechaDesde,
    hasta: fechaHasta,
    esperandoSegundo: false,
  })
  const triggerRef = useRef(null)
  const panelRef = useRef(null)
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 320 })

  const hoy = hoyBogota()
  const aplicado = ordenarRango(fechaDesde, fechaHasta)
  const etiqueta = etiquetaRango(aplicado.desde, aplicado.hasta)

  const abrir = () => {
    setBorrador({
      desde: fechaDesde,
      hasta: fechaHasta,
      esperandoSegundo: false,
    })
    setMesVista(mesInicial(fechaDesde, fechaHasta))
    setAbierto(true)
  }

  const cerrar = () => setAbierto(false)

  const aplicar = (siguiente = borrador) => {
    const orden = ordenarRango(siguiente.desde, siguiente.hasta)
    onAplicar?.(orden)
    setAbierto(false)
  }

  useEffect(() => {
    if (!abierto) return undefined
    const posicionar = () => {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect) return
      const ancho = Math.min(340, window.innerWidth - 16)
      let left = rect.left
      if (left + ancho > window.innerWidth - 8) left = window.innerWidth - ancho - 8
      if (left < 8) left = 8
      let top = rect.bottom + 8
      const altoEstimado = 420
      if (top + altoEstimado > window.innerHeight - 8) {
        top = Math.max(8, rect.top - altoEstimado - 8)
      }
      setCoords({ top, left, width: ancho })
    }
    posicionar()
    window.addEventListener('resize', posicionar)
    window.addEventListener('scroll', posicionar, true)
    return () => {
      window.removeEventListener('resize', posicionar)
      window.removeEventListener('scroll', posicionar, true)
    }
  }, [abierto])

  useEffect(() => {
    if (!abierto) return undefined
    const onKey = (event) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      cerrar()
    }
    const onPointer = (event) => {
      if (panelRef.current?.contains(event.target)) return
      if (triggerRef.current?.contains(event.target)) return
      cerrar()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('mousedown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('mousedown', onPointer)
    }
  }, [abierto])

  const celdas = useMemo(
    () => celdasMes(mesVista.anio, mesVista.mes),
    [mesVista.anio, mesVista.mes],
  )

  const irMes = (delta) => {
    setMesVista((prev) => {
      const fecha = new Date(prev.anio, prev.mes + delta, 1)
      return { anio: fecha.getFullYear(), mes: fecha.getMonth() }
    })
  }

  const elegirAtajo = (rango) => {
    const siguiente = { ...rango, esperandoSegundo: false }
    setBorrador(siguiente)
    aplicar(siguiente)
  }

  const limpiar = () => {
    setBorrador({ desde: '', hasta: '', esperandoSegundo: false })
    onAplicar?.({ desde: '', hasta: '' })
    setAbierto(false)
  }

  return (
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
        Fecha de la actividad
      </p>
      <button
        ref={triggerRef}
        type="button"
        data-testid="historial-fecha-trigger"
        aria-haspopup="dialog"
        aria-expanded={abierto}
        onClick={() => (abierto ? cerrar() : abrir())}
        className="w-full min-h-[42px] rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-left text-sm text-[#0F172A] hover:border-[#16A34A] focus:outline-none focus:ring-2 focus:ring-[#16A34A]/30"
      >
        <span className="block text-[11px] text-[#64748B]">
          {aplicado.desde || aplicado.hasta ? 'Desde – Hasta' : 'Elige un día o un rango'}
        </span>
        <span className="font-semibold">{etiqueta}</span>
      </button>
      {(aplicado.desde || aplicado.hasta) && (
        <p className="mt-1 text-[11px] text-[#475569]" data-testid="historial-fecha-indicador">
          Desde {aplicado.desde || '—'} · Hasta {aplicado.hasta || aplicado.desde || '—'}
        </p>
      )}

      {abierto && createPortal(
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Calendario de rango de fechas"
          data-testid="historial-fecha-popover"
          className="fixed z-[80] rounded-xl border border-[#E5E7EB] bg-white p-3 shadow-[0_18px_40px_-18px_rgba(15,23,42,0.45)]"
          style={{ top: coords.top, left: coords.left, width: coords.width }}
        >
          <div className="flex flex-wrap gap-1.5 mb-3">
            {[
              ['Hoy', () => elegirAtajo(atajoHoy(hoy))],
              ['Últimos 7 días', () => elegirAtajo(atajoUltimos7(hoy))],
              ['Este mes', () => elegirAtajo(atajoEsteMes(hoy))],
              ['Limpiar', limpiar],
            ].map(([label, fn]) => (
              <button
                key={label}
                type="button"
                onClick={fn}
                className="rounded-full border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-[#334155] hover:border-[#16A34A] hover:text-[#166534]"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between mb-2">
            <button
              type="button"
              aria-label="Mes anterior"
              onClick={() => irMes(-1)}
              className="h-8 w-8 rounded-md border border-[#E5E7EB] text-[#334155] hover:bg-[#F8FAFC]"
            >
              ‹
            </button>
            <p className="text-sm font-bold capitalize text-[#0F172A]">
              {MESES_ES[mesVista.mes]} {mesVista.anio}
            </p>
            <button
              type="button"
              aria-label="Mes siguiente"
              onClick={() => irMes(1)}
              className="h-8 w-8 rounded-md border border-[#E5E7EB] text-[#334155] hover:bg-[#F8FAFC]"
            >
              ›
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 mb-1">
            {DIAS_SEMANA_LD.map((dia) => (
              <span key={dia} className="text-center text-[10px] font-bold uppercase text-[#64748B]">
                {dia}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {celdas.map((ymd, idx) => {
              if (!ymd) return <span key={`vacio-${idx}`} />
              const enRango = diaEnRango(ymd, borrador.desde, borrador.hasta)
              const esExtremo = ymd === borrador.desde || ymd === borrador.hasta
              const esHoy = ymd === hoy
              return (
                <button
                  key={ymd}
                  type="button"
                  data-testid={`historial-dia-${ymd}`}
                  onClick={() => setBorrador((prev) => aplicarClicDia(prev, ymd))}
                  className={`h-9 rounded-md text-xs font-semibold transition-colors ${
                    esExtremo
                      ? 'bg-[#166534] text-white'
                      : enRango
                        ? 'bg-[#DCFCE7] text-[#166534]'
                        : 'text-[#0F172A] hover:bg-[#F1F5F9]'
                  } ${esHoy && !esExtremo ? 'ring-1 ring-[#16A34A]' : ''}`}
                >
                  {Number(ymd.slice(-2))}
                </button>
              )
            })}
          </div>

          <p className="mt-3 text-[11px] text-[#475569]">
            {borrador.esperandoSegundo
              ? `Día puntual ${borrador.desde}. Toca otra fecha para armar el rango.`
              : borrador.desde
                ? `Desde ${borrador.desde} – Hasta ${borrador.hasta}`
                : 'Toca un día para filtrar esa fecha.'}
          </p>

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={cerrar}
              className="flex-1 rounded-md border border-[#E5E7EB] px-3 py-2 text-xs font-semibold text-[#334155]"
            >
              Cancelar
            </button>
            <button
              type="button"
              data-testid="historial-fecha-aplicar"
              onClick={() => aplicar()}
              className="flex-1 rounded-md bg-[#166534] px-3 py-2 text-xs font-semibold text-white"
            >
              Aplicar
            </button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}
