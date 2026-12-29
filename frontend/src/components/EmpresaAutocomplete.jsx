import { useEffect, useMemo, useRef, useState } from 'react'
import api from '../services/api'
import useAuth from '../hooks/useAuth'
import { puedeVerDetalleEmpresas } from '../utils/empresa'
import { empresaCoincideBusqueda } from '../utils/empresaBusqueda'

export default function EmpresaAutocomplete({ value, onChange, onSelect, error, inputCls }) {
  const { user } = useAuth()
  const detalle = puedeVerDetalleEmpresas(user)
  const ruta = detalle ? '/empresas/' : '/empresas/catalogo'
  const [empresas, setEmpresas] = useState([])
  const [texto, setTexto] = useState(value || '')
  const [abierto, setAbierto] = useState(false)
  const [activo, setActivo] = useState(0)
  const caja = useRef(null)
  const listaRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    api.get(ruta).then(({ data }) => setEmpresas(data || [])).catch(() => {})
  }, [ruta])

  useEffect(() => {
    const t = setTimeout(() => {
      const q = texto.trim()
      api.get(ruta, { params: q ? { q } : {} })
        .then(({ data }) => {
          const halladas = data || []
          setEmpresas((prev) => {
            const porId = new Map()
            for (const emp of prev) porId.set(emp.id, emp)
            for (const emp of halladas) porId.set(emp.id, { ...porId.get(emp.id), ...emp })
            return Array.from(porId.values())
          })
        })
        .catch(() => {})
    }, 180)
    return () => clearTimeout(t)
  }, [texto, ruta])

  useEffect(() => {
    setTexto(value || '')
  }, [value])

  useEffect(() => {
    const cerrar = (e) => {
      if (caja.current?.contains(e.target)) return
      setAbierto(false)
    }
    document.addEventListener('mousedown', cerrar)
    return () => document.removeEventListener('mousedown', cerrar)
  }, [])

  const filtradas = useMemo(() => {
    const lista = empresas.filter((e) => empresaCoincideBusqueda(e, texto))
    return lista.slice(0, 12)
  }, [empresas, texto])

  useEffect(() => {
    if (!abierto) return
    listaRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [abierto, filtradas.length])

  const elegir = (empresa) => {
    onChange(empresa.nombre)
    onSelect?.(empresa)
    setTexto(empresa.nombre)
    setAbierto(false)
  }

  const limpiar = () => {
    setTexto('')
    onChange('')
    onSelect?.(null)
    setAbierto(true)
    setActivo(0)
    inputRef.current?.focus()
  }

  const ciudadDe = (empresa) => empresa.municipio || empresa.ciudad || ''

  return (
    <div className="relative" ref={caja} data-testid="empresa-autocomplete">
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={abierto}
          aria-autocomplete="list"
          aria-controls="empresa-sugerencias"
          aria-label="Buscar empresa por NIT o nombre"
          value={texto}
          autoComplete="off"
          placeholder="Buscar empresa por NIT o nombre..."
          className={`${inputCls || `field-input ${error ? 'border-red-500' : ''}`} ${texto ? 'pr-9' : ''}`}
          onFocus={() => setAbierto(true)}
          onClick={() => setAbierto(true)}
          onChange={(e) => {
            const v = e.target.value
            setTexto(v)
            setAbierto(true)
            setActivo(0)
            const exacta = empresas.find((emp) => emp.nombre === v)
            onChange(exacta ? exacta.nombre : '')
            onSelect?.(exacta || null)
          }}
          onKeyDown={(e) => {
            if (!abierto && (e.key === 'ArrowDown' || e.key === 'Enter')) {
              setAbierto(true)
              return
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActivo((i) => Math.min(i + 1, Math.max(filtradas.length - 1, 0)))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActivo((i) => Math.max(i - 1, 0))
            } else if (e.key === 'Enter' && filtradas[activo]) {
              e.preventDefault()
              elegir(filtradas[activo])
            } else if (e.key === 'Escape') {
              e.stopPropagation()
              setAbierto(false)
            }
          }}
        />
        {texto ? (
          <button
            type="button"
            aria-label="Limpiar empresa"
            data-testid="empresa-autocomplete-limpiar"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-ink-400 hover:text-ink-700 dark:text-slate-300 dark:hover:text-white"
            onMouseDown={(ev) => ev.preventDefault()}
            onClick={limpiar}
          >
            ×
          </button>
        ) : null}
      </div>
      {abierto && (
        <ul
          ref={listaRef}
          id="empresa-sugerencias"
          role="listbox"
          data-testid="empresa-sugerencias"
          className="mt-1 w-full max-h-56 overflow-y-auto overscroll-contain bg-white border border-ink-200 rounded-md shadow-sm dark:bg-slate-800 dark:border-slate-500"
        >
          {filtradas.length === 0 ? (
            <li className="px-3 py-2 text-sm text-ink-400 dark:text-slate-300">Sin empresas para “{texto}”</li>
          ) : filtradas.map((e, i) => (
            <li key={e.id} role="option" aria-selected={i === activo}>
              <button
                type="button"
                onMouseDown={(ev) => ev.preventDefault()}
                onClick={() => elegir(e)}
                className={`w-full text-left px-3 py-2 text-sm ${i === activo ? 'bg-primary-50 text-primary-900 dark:bg-emerald-900/40 dark:text-emerald-100' : 'text-ink-800 hover:bg-ink-50 dark:text-slate-100 dark:hover:bg-slate-700'}`}
              >
                <span className="font-semibold block">{e.nombre}</span>
                <span className="text-xs text-ink-500 dark:text-slate-300">
                  {[e.nit ? `NIT ${e.nit}` : null, ciudadDe(e) || null].filter(Boolean).join(' · ')}
                </span>
                {detalle && (
                  <span className="text-xs text-primary-800 font-semibold block dark:text-emerald-300">
                    {(e.sucursales_activas_count || 0) > 0
                      ? `${e.sucursales_activas_count} sucursal${e.sucursales_activas_count !== 1 ? 'es' : ''} activa${e.sucursales_activas_count !== 1 ? 's' : ''}`
                      : 'Sin sucursales activas'}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
