import { useState, useEffect, useCallback, useMemo } from 'react'
import api from '../services/api'
import EmpresaModal from './EmpresaModal'
import SucursalModal from './SucursalModal'
import AlertBanner from './ui/AlertBanner'
import ConfirmModal from './ui/ConfirmModal'
import { getErrorMessage } from '../utils/apiError'
import { notify } from '../utils/notify'
import { formatCelular } from '../utils/celular'
import AbrirEnGoogleMaps from './AbrirEnGoogleMaps'

function iniciales(nombre) {
  if (!nombre) return '?'
  return nombre.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
}

function perfilCompleto(emp) {
  return Boolean(
    String(emp?.direccion || '').trim()
    && String(emp?.municipio || '').trim()
    && String(emp?.persona_contacto || '').trim()
    && String(emp?.celular || '').trim(),
  )
}

function sucursalesDe(emp) {
  return emp?.sucursales || []
}

function conteoSucursales(emp) {
  return emp?.sucursales_count ?? sucursalesDe(emp).length
}

function nitPlano(valor) {
  return String(valor || '').replace(/\D/g, '')
}

function coincideBusqueda(emp, termino) {
  if (!termino) return true
  const q = termino.trim().toLowerCase()
  if (!q) return true
  const nombre = String(emp.nombre || '').toLowerCase()
  const municipio = String(emp.municipio || '').toLowerCase()
  const nit = String(emp.nit || '').toLowerCase()
  const qDigitos = nitPlano(q)
  return nombre.includes(q)
    || municipio.includes(q)
    || nit.includes(q)
    || (qDigitos && nitPlano(emp.nit).includes(qDigitos))
}

function Avatar({ nombre, tono = 'verde', size = 'md' }) {
  const sizes = size === 'lg' ? 'w-14 h-14 text-lg' : 'w-10 h-10 text-xs'
  const cls = tono === 'verde'
    ? 'bg-[#1A6B3A] text-white'
    : 'bg-ink-100 text-ink-500'
  return (
    <div className={`${sizes} ${cls} rounded-full flex items-center justify-center font-bold shrink-0`}>
      {iniciales(nombre)}
    </div>
  )
}

function BadgePerfil({ completo, oscuro = false }) {
  if (completo) {
    return (
      <span className={oscuro
        ? 'inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide bg-[#ECFDF5] text-[#166534] border border-[#BBF7D0]'
        : 'badge-ok'}
      >
        Perfil completo
      </span>
    )
  }
  return (
    <span className={oscuro
      ? 'inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]'
      : 'badge-warn'}
    >
      Por completar
    </span>
  )
}

export default function EmpresasView({ soloCrear = false }) {
  const [empresas, setEmpresas] = useState([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editando, setEditando] = useState(null)
  const [error, setError] = useState(null)
  const [seleccionadaId, setSeleccionadaId] = useState(null)
  const [detalleMovil, setDetalleMovil] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState('todas')
  const [sucursalModal, setSucursalModal] = useState(null)
  const [cambioEstado, setCambioEstado] = useState(null)
  const [guardandoEstado, setGuardandoEstado] = useState(false)
  const [copiado, setCopiado] = useState(false)

  const fetchEmpresas = useCallback(async (preferId = null) => {
    setLoading(true)
    setError(null)
    try {
      const { data } = await api.get('/empresas/')
      setEmpresas(data)
      setSeleccionadaId((actual) => {
        const objetivo = preferId || actual
        if (objetivo && data.some((e) => e.id === objetivo)) return objetivo
        return data[0]?.id ?? null
      })
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudieron cargar las empresas'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchEmpresas() }, [fetchEmpresas])

  const conteos = useMemo(() => ({
    todas: empresas.length,
    sucursales: empresas.filter((e) => conteoSucursales(e) > 0).length,
    incompletas: empresas.filter((e) => !perfilCompleto(e)).length,
  }), [empresas])

  const filtradas = useMemo(() => empresas.filter((emp) => {
    if (!coincideBusqueda(emp, busqueda)) return false
    if (filtro === 'sucursales') return conteoSucursales(emp) > 0
    if (filtro === 'incompletas') return !perfilCompleto(emp)
    return true
  }), [empresas, busqueda, filtro])

  const seleccionada = useMemo(
    () => empresas.find((e) => e.id === seleccionadaId) || filtradas[0] || null,
    [empresas, seleccionadaId, filtradas],
  )

  useEffect(() => {
    if (!filtradas.length) return
    if (!filtradas.some((e) => e.id === seleccionadaId)) {
      setSeleccionadaId(filtradas[0].id)
    }
  }, [filtradas, seleccionadaId])

  const abrirCrear = () => { setEditando(null); setShowModal(true) }
  const abrirEditar = (emp) => { setEditando(emp); setShowModal(true) }

  const seleccionar = (emp) => {
    setSeleccionadaId(emp.id)
    setDetalleMovil(true)
    setCopiado(false)
  }

  const copiarCelular = async (celular) => {
    const texto = String(celular || '')
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(texto)
      } else {
        const area = document.createElement('textarea')
        area.value = texto
        area.setAttribute('readonly', '')
        area.style.position = 'absolute'
        area.style.left = '-9999px'
        document.body.appendChild(area)
        area.select()
        document.execCommand('copy')
        document.body.removeChild(area)
      }
      setCopiado(true)
      notify.success('Celular copiado')
      setTimeout(() => setCopiado(false), 1800)
    } catch {
      notify.error('No se pudo copiar el celular')
    }
  }

  const confirmarEstado = async () => {
    if (!cambioEstado) return
    setGuardandoEstado(true)
    try {
      await api.patch(
        `/empresas/${cambioEstado.empresa.id}/sucursales/${cambioEstado.sucursal.id}/estado`,
        { activa: !cambioEstado.sucursal.activa },
      )
      notify.success(cambioEstado.sucursal.activa ? 'Sucursal desactivada' : 'Sucursal reactivada')
      const id = cambioEstado.empresa.id
      setCambioEstado(null)
      fetchEmpresas(id)
    } catch (err) {
      notify.apiError(err, 'No se pudo cambiar el estado de la sucursal')
    } finally {
      setGuardandoEstado(false)
    }
  }

  const chips = [
    { key: 'todas', label: 'Todas', count: conteos.todas },
    { key: 'sucursales', label: 'Con sucursales', count: conteos.sucursales },
    { key: 'incompletas', label: 'Por completar', count: conteos.incompletas },
  ]

  const lista = (
    <aside className="flex flex-col h-full min-h-0 bg-white border border-[#E5E7EB] rounded-md shadow-[0_1px_2px_rgba(15,23,42,0.04)] w-full lg:w-[380px] lg:shrink-0 overflow-hidden">
      <div className="px-4 pt-4 pb-3 border-b border-[#E5E7EB] shrink-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Recreación</p>
            <h2 className="text-xl font-bold text-[#111827] mt-0.5">Empresas</h2>
          </div>
          <button type="button" onClick={abrirCrear} className="btn-primary btn-sm shrink-0">
            + Registrar
          </button>
        </div>
        <div className="relative mt-3">
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por nombre, NIT o municipio"
            className="field-input pl-9 py-2 text-sm"
          />
        </div>
        <div className="flex flex-wrap gap-1.5 mt-3">
          {chips.map((chip) => {
            const activo = filtro === chip.key
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => setFiltro(chip.key)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                  activo
                    ? 'bg-[#ECFDF5] text-[#166534] border-[#BBF7D0]'
                    : 'bg-white text-[#4B5563] border-[#E5E7EB] hover:border-[#1A6B3A]'
                }`}
              >
                {chip.label}
                <span className={`min-w-[1.15rem] h-4 px-1 rounded-full text-[10px] flex items-center justify-center ${
                  activo ? 'bg-[#1A6B3A] text-white' : 'bg-ink-100 text-ink-600'
                }`}
                >
                  {chip.count}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto scroll-area">
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#1A6B3A]" />
          </div>
        ) : filtradas.length === 0 ? (
          <div className="text-center py-12 px-4">
            <p className="text-sm font-semibold text-[#111827]">Sin empresas para mostrar</p>
            <p className="text-xs text-[#6B7280] mt-1">
              {empresas.length === 0 ? 'Registra la primera empresa para empezar' : 'Prueba otro término o filtro'}
            </p>
            {empresas.length === 0 && (
              <button type="button" onClick={abrirCrear} className="btn-primary btn-sm mt-4">
                + Registrar
              </button>
            )}
          </div>
        ) : filtradas.map((emp) => {
          const activa = seleccionada?.id === emp.id
          const completa = perfilCompleto(emp)
          const total = conteoSucursales(emp)
          return (
            <button
              key={emp.id}
              type="button"
              onClick={() => seleccionar(emp)}
              className={`w-full text-left px-3 py-3 flex items-start gap-3 border-l-4 transition-colors ${
                activa
                  ? 'bg-[#ECFDF5] border-l-[#1A6B3A]'
                  : 'bg-white border-l-transparent hover:bg-ink-50'
              }`}
            >
              <Avatar nombre={emp.nombre} tono={activa || completa ? 'verde' : 'gris'} />
              <div className="min-w-0 flex-1">
                <p className="font-bold text-sm text-[#111827] truncate">{emp.nombre}</p>
                <p className="text-[11px] font-mono text-[#4B5563] mt-0.5 truncate">{emp.nit}</p>
                {completa ? (
                  <p className="text-xs text-[#6B7280] mt-0.5 truncate">{emp.municipio}</p>
                ) : (
                  <p className="text-xs font-semibold text-[#B45309] mt-0.5">Por completar</p>
                )}
              </div>
              <span
                className={`mt-0.5 w-7 h-7 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                  total >= 1 ? 'bg-[#ECFDF5] text-[#166534] border border-[#BBF7D0]' : 'bg-ink-100 text-ink-500'
                }`}
                title={`${total} sucursal${total !== 1 ? 'es' : ''}`}
              >
                {total}
              </span>
            </button>
          )
        })}
      </div>

      <div className="px-4 py-2.5 border-t border-[#E5E7EB] shrink-0">
        <p className="text-xs text-[#6B7280]">
          Mostrando {filtradas.length} de {empresas.length} empresa{empresas.length !== 1 ? 's' : ''}
        </p>
      </div>
    </aside>
  )

  const sucursales = sucursalesDe(seleccionada)
  const completa = perfilCompleto(seleccionada)
  const tieneSede = Boolean(seleccionada?.direccion || seleccionada?.latitud)
  const tieneContacto = Boolean(seleccionada?.persona_contacto || seleccionada?.celular)

  const ficha = !seleccionada ? (
    <section className="flex-1 min-w-0 bg-white border border-[#E5E7EB] rounded-md shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex items-center justify-center p-8">
      <p className="text-sm text-[#6B7280]">Selecciona una empresa para ver su ficha</p>
    </section>
  ) : (
    <section className="flex-1 min-w-0 h-full min-h-0 overflow-y-auto scroll-area space-y-4">
      <button
        type="button"
        onClick={() => setDetalleMovil(false)}
        className="lg:hidden inline-flex items-center gap-1.5 text-sm font-semibold text-[#1A6B3A]"
      >
        ← Volver a empresas
      </button>

      <div className="bg-[#111827] text-white rounded-md overflow-hidden">
        <div className="px-4 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-start gap-4">
          <Avatar nombre={seleccionada.nombre} tono="verde" size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xl sm:text-2xl font-bold text-white break-words">{seleccionada.nombre}</h3>
              <BadgePerfil completo={completa} oscuro />
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <span className="font-mono text-xs bg-white/10 text-white px-2.5 py-1 rounded-full">{seleccionada.nit}</span>
              {seleccionada.municipio && (
                <span className="inline-flex items-center gap-1 text-xs text-[#9CA3AF]">
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a2 2 0 01-2.828 0l-4.243-4.243a8 8 0 1111.314 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  {seleccionada.municipio}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => abrirEditar(seleccionada)}
            className="btn-secondary btn-sm self-start bg-white/10 border-white/20 text-white hover:bg-white/20 hover:text-white hover:border-white/30"
          >
            Editar
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-px bg-white/10">
          <div className="bg-[#111827] px-4 sm:px-6 py-3">
            <p className="text-[11px] uppercase tracking-wider text-[#9CA3AF] font-semibold">Sucursales</p>
            <p className="text-lg font-bold text-white mt-0.5">{conteoSucursales(seleccionada)}</p>
          </div>
          <div className="bg-[#111827] px-4 sm:px-6 py-3">
            <p className="text-[11px] uppercase tracking-wider text-[#9CA3AF] font-semibold">Activas</p>
            <p className="text-lg font-bold text-white mt-0.5">
              {seleccionada.sucursales_activas_count ?? sucursales.filter((s) => s.activa).length}
            </p>
          </div>
          <div className="bg-[#111827] px-4 sm:px-6 py-3 col-span-2 sm:col-span-1">
            <p className="text-[11px] uppercase tracking-wider text-[#9CA3AF] font-semibold">Perfil</p>
            <p className="text-lg font-bold text-white mt-0.5">{completa ? 'Completo' : 'Por completar'}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <article className="card-corp p-4 sm:p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Sede principal</p>
          {tieneSede || seleccionada.municipio ? (
            <>
              <p className="text-sm font-semibold text-[#111827] mt-2 break-words">
                {seleccionada.direccion || 'Dirección pendiente'}
              </p>
              <p className="text-sm text-[#4B5563] mt-1">{seleccionada.municipio || 'Municipio pendiente'}</p>
              {seleccionada.observacion && (
                <p className="text-xs text-[#6B7280] mt-2 break-words">{seleccionada.observacion}</p>
              )}
              <div className="mt-4">
                {tieneSede ? (
                  <AbrirEnGoogleMaps
                    latitud={seleccionada.latitud}
                    longitud={seleccionada.longitud}
                    direccion={seleccionada.direccion}
                    municipio={seleccionada.municipio}
                    variant="button"
                  />
                ) : (
                  <button type="button" onClick={() => abrirEditar(seleccionada)} className="btn-primary btn-sm">
                    Completar sede
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="mt-3">
              <p className="text-sm text-[#6B7280]">La sede principal aún no tiene dirección ni municipio.</p>
              <button type="button" onClick={() => abrirEditar(seleccionada)} className="btn-primary btn-sm mt-3">
                Completar sede
              </button>
            </div>
          )}
        </article>

        <article className="card-corp p-4 sm:p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Contacto</p>
          {tieneContacto ? (
            <div className="flex items-start gap-3 mt-3">
              <Avatar nombre={seleccionada.persona_contacto || seleccionada.nombre} tono="verde" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#111827] break-words">
                  {seleccionada.persona_contacto || 'Sin nombre de contacto'}
                </p>
                {seleccionada.celular ? (
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    <p className="text-sm font-mono text-[#4B5563]">{formatCelular(seleccionada.celular)}</p>
                    <button
                      type="button"
                      onClick={() => copiarCelular(seleccionada.celular)}
                      className="text-[11px] font-semibold uppercase tracking-wide text-[#1A6B3A] hover:underline"
                    >
                      {copiado ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-[#B45309] mt-1">Celular pendiente</p>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-3">
              <p className="text-sm text-[#6B7280]">Sin contacto registrado</p>
              <button
                type="button"
                onClick={() => abrirEditar(seleccionada)}
                className="text-sm font-semibold text-[#1A6B3A] hover:underline mt-2"
              >
                Completar contacto
              </button>
            </div>
          )}
        </article>
      </div>

      <article className="card-corp overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-[#E5E7EB] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <h4 className="text-sm font-bold text-[#111827]">Sucursales</h4>
            <span className="inline-flex items-center justify-center min-w-[1.5rem] h-6 px-1.5 rounded-full bg-[#ECFDF5] text-[#166534] border border-[#BBF7D0] text-xs font-bold">
              {sucursales.length}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSucursalModal({ empresa: seleccionada, sucursal: null })}
            className="btn-primary btn-sm shrink-0"
          >
            + Nueva sucursal
          </button>
        </div>

        {sucursales.length === 0 ? (
          <div className="px-4 sm:px-5 py-10 text-center">
            <p className="text-sm font-semibold text-[#111827]">Esta empresa aún no tiene sucursales</p>
            <p className="text-xs text-[#6B7280] mt-1">Agrega la primera sede adicional en el Tolima.</p>
            <button
              type="button"
              onClick={() => setSucursalModal({ empresa: seleccionada, sucursal: null })}
              className="btn-primary btn-sm mt-4"
            >
              + Nueva sucursal
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#E5E7EB]">
            {sucursales.map((suc) => (
              <div key={suc.id} className={`px-4 sm:px-5 py-4 ${suc.activa ? 'bg-white' : 'bg-ink-50'}`}>
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-[#111827] break-words">
                        {suc.municipio} — {suc.direccion}
                      </p>
                      <span className={suc.activa ? 'badge-ok' : 'badge-corp'}>
                        {suc.activa ? 'Activa' : 'Inactiva'}
                      </span>
                    </div>
                    <p className="text-xs text-[#4B5563] mt-1 break-words">
                      {suc.persona_contacto} · {formatCelular(suc.celular)}
                    </p>
                    <div className="mt-2">
                      <AbrirEnGoogleMaps
                        latitud={suc.latitud}
                        longitud={suc.longitud}
                        direccion={suc.direccion}
                        municipio={suc.municipio}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setSucursalModal({ empresa: seleccionada, sucursal: suc })}
                      className="btn-secondary btn-sm"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setCambioEstado({ empresa: seleccionada, sucursal: suc })}
                      className={suc.activa ? 'btn-danger btn-sm' : 'btn-outline btn-sm'}
                    >
                      {suc.activa ? 'Desactivar' : 'Reactivar'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </article>
    </section>
  )

  return (
    <>
      {error && (
        <div className="mb-4">
          <AlertBanner tone="error" title="No se pudieron cargar las empresas" onRetry={() => fetchEmpresas()}>
            {error}
          </AlertBanner>
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-4 min-h-[calc(100dvh-8.5rem)] lg:min-h-[calc(100dvh-6.5rem)]">
        <div className={`${detalleMovil ? 'hidden lg:flex' : 'flex'} flex-col min-h-0 h-[calc(100dvh-8.5rem)] lg:h-[calc(100dvh-6.5rem)]`}>
          {lista}
        </div>
        <div className={`${detalleMovil ? 'flex' : 'hidden lg:flex'} flex-col min-h-0 flex-1 h-[calc(100dvh-8.5rem)] lg:h-[calc(100dvh-6.5rem)]`}>
          {ficha}
        </div>
      </div>

      {showModal && (
        <EmpresaModal
          empresa={editando}
          onClose={() => { setShowModal(false); setEditando(null) }}
          onSuccess={() => fetchEmpresas(editando?.id)}
        />
      )}

      {sucursalModal && (
        <SucursalModal
          empresa={sucursalModal.empresa}
          sucursal={sucursalModal.sucursal}
          onClose={() => setSucursalModal(null)}
          onSuccess={() => fetchEmpresas(sucursalModal.empresa.id)}
        />
      )}

      {cambioEstado && (
        <ConfirmModal
          title={cambioEstado.sucursal.activa ? 'Desactivar sucursal' : 'Reactivar sucursal'}
          message={
            cambioEstado.sucursal.activa
              ? `¿Desactivar la sucursal ${cambioEstado.sucursal.municipio} — ${cambioEstado.sucursal.direccion}? Seguirá en el historial, pero no aparecerá al radicar solicitudes.`
              : `¿Reactivar la sucursal ${cambioEstado.sucursal.municipio} — ${cambioEstado.sucursal.direccion}?`
          }
          confirmLabel={cambioEstado.sucursal.activa ? 'Desactivar' : 'Reactivar'}
          tone={cambioEstado.sucursal.activa ? 'danger' : 'primary'}
          loading={guardandoEstado}
          onClose={() => setCambioEstado(null)}
          onConfirm={confirmarEstado}
        />
      )}
    </>
  )
}
