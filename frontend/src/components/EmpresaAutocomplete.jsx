import { useEffect, useMemo, useRef, useState } from 'react'
import api from '../services/api'
import useAuth from '../hooks/useAuth'
import { puedeVerDetalleEmpresas } from '../utils/empresa'

function coincide(empresa, termino) {
  const q = (termino || '').trim().toLowerCase()
  if (!q) return true
  const nombre = (empresa.nombre || '').toLowerCase()
  const nit = (empresa.nit || '').toLowerCase()
  const nitPlano = nit.replace(/\D/g, '')
  const qPlano = q.replace(/\D/g, '')
  return nombre.includes(q) || nit.includes(q) || (qPlano && nitPlano.includes(qPlano))
}

export default function EmpresaAutocomplete({ value, onChange, onSelect, error, inputCls }) {
  const { user } = useAuth()
  const detalle = puedeVerDetalleEmpresas(user)
  const ruta = detalle ? '/empresas/' : '/empresas/catalogo'
  const [empresas, setEmpresas] = useState([])
  const [texto, setTexto] = useState(value || '')
  const [abierto, setAbierto] = useState(false)
  const [activo, setActivo] = useState(0)
  const caja = useRef(null)

  useEffect(() => {
    api.get(ruta).then(({ data }) => setEmpresas(data || [])).catch(() => {})
  }, [ruta])

  useEffect(() => {
    const t = setTimeout(() => {
      const q = texto.trim()
      api.get(ruta, { params: q ? { q } : {} })
        .then(({ data }) => setEmpresas(data || []))
        .catch(() => {})
    }, 180)
    return () => clearTimeout(t)
  }, [texto, ruta])

  useEffect(() => {
    setTexto(value || '')
  }, [value])

  useEffect(() => {
    const cerrar = (e) => {
      if (caja.current && !caja.current.contains(e.target)) setAbierto(false)
    }
    document.addEventListener('mousedown', cerrar)
    return () => document.removeEventListener('mousedown', cerrar)
  }, [])

  const filtradas = useMemo(() => {
    const lista = empresas.filter((e) => coincide(e, texto))
    return lista.slice(0, 12)
  }, [empresas, texto])

  const elegir = (empresa) => {
    onChange(empresa.nombre)
    onSelect?.(empresa)
    setTexto(empresa.nombre)
    setAbierto(false)
  }

  return (
    <div className="relative" ref={caja}>
      <input
        type="text"
        value={texto}
        autoComplete="off"
        placeholder={detalle ? 'Buscar empresa por NIT o nombre...' : 'Buscar empresa por nombre...'}
        className={inputCls || `field-input ${error ? 'border-red-500' : ''}`}
        onFocus={() => setAbierto(true)}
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
      {abierto && (
        <ul className="absolute z-20 mt-1 w-full max-h-56 overflow-y-auto bg-white border border-ink-200 rounded-md shadow-sm">
          {filtradas.length === 0 ? (
            <li className="px-3 py-2 text-sm text-ink-400">Sin empresas para “{texto}”</li>
          ) : filtradas.map((e, i) => (
            <li key={e.id}>
              <button
                type="button"
                onMouseDown={(ev) => ev.preventDefault()}
                onClick={() => elegir(e)}
                className={`w-full text-left px-3 py-2 text-sm ${i === activo ? 'bg-primary-50 text-primary-900' : 'text-ink-800 hover:bg-ink-50'}`}
              >
                <span className="font-semibold block">{e.nombre}</span>
                {detalle && (
                  <>
                    <span className="text-xs text-ink-500">
                      NIT {e.nit}
                      {e.municipio ? ` · ${e.municipio}` : ''}
                    </span>
                    <span className="text-xs text-primary-800 font-semibold block">
                      {(e.sucursales_activas_count || 0) > 0
                        ? `${e.sucursales_activas_count} sucursal${e.sucursales_activas_count !== 1 ? 'es' : ''} activa${e.sucursales_activas_count !== 1 ? 's' : ''}`
                        : 'Sin sucursales activas'}
                    </span>
                  </>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
