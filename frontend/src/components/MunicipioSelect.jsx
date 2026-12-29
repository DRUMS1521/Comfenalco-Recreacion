import { useEffect, useMemo, useRef, useState } from 'react'
import { MUNICIPIOS_TOLIMA, municipioOficial, normalizarMunicipio } from '../data/municipiosTolima'
import { fieldErrorCls } from './ui/FieldMessage'

export default function MunicipioSelect({
  value,
  onChange,
  error,
  name = 'municipio',
  placeholder = 'Busca un municipio del Tolima...',
}) {
  const [texto, setTexto] = useState(value || '')
  const [abierto, setAbierto] = useState(false)
  const [activo, setActivo] = useState(0)
  const caja = useRef(null)
  const listaRef = useRef(null)

  useEffect(() => {
    setTexto(value || '')
  }, [value])

  useEffect(() => {
    const cerrar = (e) => {
      if (caja.current?.contains(e.target)) return
      setAbierto(false)
      const oficial = municipioOficial(texto)
      if (oficial) {
        setTexto(oficial)
        if (oficial !== value) onChange(oficial)
      } else if (!texto.trim()) {
        onChange('')
      } else {
        setTexto(value || '')
      }
    }
    document.addEventListener('mousedown', cerrar)
    return () => document.removeEventListener('mousedown', cerrar)
  }, [texto, value, onChange])

  const filtrados = useMemo(() => {
    const q = normalizarMunicipio(texto)
    const lista = !q
      ? MUNICIPIOS_TOLIMA
      : MUNICIPIOS_TOLIMA.filter((m) => normalizarMunicipio(m).includes(q))
    return lista
  }, [texto])

  useEffect(() => {
    if (!abierto) return
    listaRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [abierto, filtrados.length])

  const elegir = (municipio) => {
    onChange(municipio)
    setTexto(municipio)
    setAbierto(false)
  }

  return (
    <div className="relative" ref={caja} data-testid="municipio-select">
      <input
        type="text"
        name={name}
        value={texto}
        autoComplete="off"
        placeholder={placeholder}
        className={fieldErrorCls(!!error)}
        onFocus={() => setAbierto(true)}
        onClick={() => setAbierto(true)}
        onChange={(e) => {
          const v = e.target.value
          setTexto(v)
          setAbierto(true)
          setActivo(0)
          const oficial = municipioOficial(v)
          onChange(oficial || '')
        }}
        onKeyDown={(e) => {
          if (!abierto && (e.key === 'ArrowDown' || e.key === 'Enter')) {
            setAbierto(true)
            return
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActivo((i) => Math.min(i + 1, Math.max(filtrados.length - 1, 0)))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActivo((i) => Math.max(i - 1, 0))
          } else if (e.key === 'Enter' && filtrados[activo]) {
            e.preventDefault()
            elegir(filtrados[activo])
          } else if (e.key === 'Escape') {
            e.stopPropagation()
            setAbierto(false)
          }
        }}
      />
      {abierto && (
        <ul
          ref={listaRef}
          role="listbox"
          data-testid="municipio-sugerencias"
          className="mt-1 w-full max-h-48 overflow-y-auto overscroll-contain bg-white border border-ink-200 rounded-md shadow-sm"
        >
          {filtrados.length === 0 ? (
            <li className="px-3 py-2 text-sm text-ink-400">Ningún municipio del Tolima coincide</li>
          ) : filtrados.map((m, i) => (
            <li key={m} role="option" aria-selected={i === activo}>
              <button
                type="button"
                onMouseDown={(ev) => ev.preventDefault()}
                onClick={() => elegir(m)}
                className={`w-full text-left px-3 py-2 text-sm ${
                  i === activo ? 'bg-primary-50 text-primary-900' : 'text-ink-800 hover:bg-ink-50'
                }`}
              >
                {m}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
