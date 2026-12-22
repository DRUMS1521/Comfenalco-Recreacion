import { useState, useEffect, useCallback } from 'react'
import api from '../services/api'
import EmpresaModal from './EmpresaModal'
import SucursalModal from './SucursalModal'
import AlertBanner from './ui/AlertBanner'
import ConfirmModal from './ui/ConfirmModal'
import { getErrorMessage } from '../utils/apiError'
import { notify } from '../utils/notify'
import AbrirEnGoogleMaps from './AbrirEnGoogleMaps'

const PER_PAGE = 10

function etiquetaSucursales(emp) {
  const total = emp.sucursales_count ?? (emp.sucursales || []).length
  if (!total) return 'Sin sucursales'
  const activas = emp.sucursales_activas_count ?? (emp.sucursales || []).filter((s) => s.activa).length
  if (activas === total) return `${total} sucursal${total !== 1 ? 'es' : ''}`
  return `${activas} activa${activas !== 1 ? 's' : ''} · ${total} en total`
}

export default function EmpresasView({ soloCrear = false }) {
  const [empresas, setEmpresas] = useState([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editando, setEditando] = useState(null)
  const [page, setPage] = useState(1)
  const [error, setError] = useState(null)
  const [abierta, setAbierta] = useState(null)
  const [sucursalModal, setSucursalModal] = useState(null)
  const [cambioEstado, setCambioEstado] = useState(null)
  const [guardandoEstado, setGuardandoEstado] = useState(false)

  const fetchEmpresas = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const { data } = await api.get('/empresas/')
      setEmpresas(data)
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudieron cargar las empresas'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchEmpresas() }, [fetchEmpresas])

  const totalPages = Math.max(1, Math.ceil(empresas.length / PER_PAGE))
  const paginated = empresas.slice((page - 1) * PER_PAGE, page * PER_PAGE)

  const confirmarEstado = async () => {
    if (!cambioEstado) return
    setGuardandoEstado(true)
    try {
      await api.patch(
        `/empresas/${cambioEstado.empresa.id}/sucursales/${cambioEstado.sucursal.id}/estado`,
        { activa: !cambioEstado.sucursal.activa },
      )
      notify.success(cambioEstado.sucursal.activa ? 'Sucursal desactivada' : 'Sucursal reactivada')
      setCambioEstado(null)
      fetchEmpresas()
    } catch (err) {
      notify.apiError(err, 'No se pudo cambiar el estado de la sucursal')
    } finally {
      setGuardandoEstado(false)
    }
  }

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-ink-100">
        <div>
          <p className="text-xs text-ink-400 uppercase tracking-wider font-semibold">
            {empresas.length} empresa{empresas.length !== 1 ? 's' : ''} registrada{empresas.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button onClick={() => { setEditando(null); setShowModal(true) }} className="btn-primary btn-sm self-start sm:self-auto">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          {soloCrear ? 'Crear empresa' : 'Registrar empresa'}
        </button>
      </div>

      {error && (
        <div className="p-4">
          <AlertBanner tone="error" title="No se pudieron cargar las empresas" onRetry={fetchEmpresas}>
            {error}
          </AlertBanner>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
        </div>
      ) : error ? null : empresas.length === 0 ? (
        <div className="text-center py-16 px-4">
          <div className="w-14 h-14 border border-ink-200 rounded-md flex items-center justify-center mx-auto mb-4">
            <svg className="w-6 h-6 text-ink-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
            </svg>
          </div>
          <h3 className="text-ink-700 font-semibold mb-1">Sin empresas registradas</h3>
          <p className="text-ink-400 text-sm mb-4">Registra la primera empresa para empezar</p>
          <button onClick={() => { setEditando(null); setShowModal(true) }} className="btn-primary">
            {soloCrear ? 'Crear empresa' : 'Registrar empresa'}
          </button>
        </div>
      ) : (
        <>
          <div className="divide-y divide-ink-100">
            {paginated.map((emp, idx) => {
              const expandida = abierta === emp.id
              const sucursales = emp.sucursales || []
              return (
                <article key={emp.id} className="px-4 sm:px-5 py-4">
                  <div className="flex flex-col lg:flex-row lg:items-start gap-3">
                    <button
                      type="button"
                      onClick={() => setAbierta(expandida ? null : emp.id)}
                      className="flex items-start gap-3 text-left min-w-0 flex-1"
                    >
                      <div className="w-8 h-8 border border-ink-200 rounded-md flex items-center justify-center shrink-0 mt-0.5">
                        <svg className="w-4 h-4 text-primary-800" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                            d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                        </svg>
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-ink-400 text-xs font-mono">{(page - 1) * PER_PAGE + idx + 1}</span>
                          <h3 className="font-semibold text-ink-800 break-words">{emp.nombre}</h3>
                          <span className="font-mono text-ink-600 border border-ink-200 px-2 py-0.5 rounded-md text-xs">
                            {emp.nit}
                          </span>
                        </div>
                        <p className="text-xs text-ink-500 mt-1 break-words">
                          {[emp.municipio, emp.direccion].filter(Boolean).join(' · ') || 'Sede principal sin completar'}
                        </p>
                        {(emp.direccion || emp.latitud) && (
                          <span onClick={(e) => e.stopPropagation()}>
                            <AbrirEnGoogleMaps
                              latitud={emp.latitud}
                              longitud={emp.longitud}
                              direccion={emp.direccion}
                              municipio={emp.municipio}
                            />
                          </span>
                        )}
                        <p className="text-xs text-ink-400 mt-0.5 break-words">
                          {[emp.persona_contacto, emp.celular].filter(Boolean).join(' · ') || 'Sin contacto registrado'}
                        </p>
                        <p className="text-xs font-semibold text-primary-800 mt-1">{etiquetaSucursales(emp)}</p>
                      </div>
                    </button>
                    <div className="flex flex-wrap gap-2 lg:justify-end">
                      <button
                        type="button"
                        onClick={() => setAbierta(expandida ? null : emp.id)}
                        className="btn-secondary btn-sm"
                      >
                        {expandida ? 'Ocultar sucursales' : 'Ver sucursales'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSucursalModal({ empresa: emp, sucursal: null })}
                        className="btn-outline btn-sm"
                      >
                        Crear sucursal
                      </button>
                      <button
                        type="button"
                        onClick={() => { setEditando(emp); setShowModal(true) }}
                        className="btn-secondary btn-sm"
                      >
                        Editar
                      </button>
                    </div>
                  </div>

                  {expandida && (
                    <div className="mt-3 ml-0 sm:ml-11 space-y-2">
                      <div className="border border-primary-100 bg-primary-50 rounded-md p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-primary-800">Sede principal</p>
                        <p className="text-sm text-ink-800 mt-1 break-words">
                          {(emp.municipio || 'Municipio pendiente')} — {emp.direccion || 'Dirección pendiente'}
                        </p>
                        <p className="text-xs text-ink-500 mt-0.5">
                          {[emp.persona_contacto, emp.celular].filter(Boolean).join(' · ') || 'Sin contacto'}
                        </p>
                        {emp.observacion && <p className="text-xs text-ink-400 mt-1">{emp.observacion}</p>}
                        <div className="mt-2">
                          <AbrirEnGoogleMaps
                            latitud={emp.latitud}
                            longitud={emp.longitud}
                            direccion={emp.direccion}
                            municipio={emp.municipio}
                          />
                        </div>
                      </div>
                      {sucursales.length === 0 ? (
                        <p className="text-xs text-ink-400 px-1">Esta empresa aún no tiene sucursales.</p>
                      ) : sucursales.map((suc) => (
                        <div key={suc.id} className={`border rounded-md p-3 ${suc.activa ? 'border-ink-200 bg-white' : 'border-ink-100 bg-ink-50'}`}>
                          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-ink-800 break-words">
                                {suc.municipio} — {suc.direccion}
                              </p>
                              <p className="text-xs text-ink-500 mt-0.5 break-words">
                                {suc.persona_contacto} · {suc.celular}
                              </p>
                              <span className={`inline-flex mt-1 text-[10px] font-semibold uppercase tracking-wide ${suc.activa ? 'text-primary-800' : 'text-ink-400'}`}>
                                {suc.activa ? 'Activa' : 'Inactiva'}
                              </span>
                              <div className="mt-1">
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
                                onClick={() => setSucursalModal({ empresa: emp, sucursal: suc })}
                                className="btn-secondary btn-sm"
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                onClick={() => setCambioEstado({ empresa: emp, sucursal: suc })}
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
              )
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2 px-5 py-3 border-t border-ink-100">
              <p className="text-xs text-ink-400">
                Página {page} de {totalPages}
              </p>
              <div className="flex flex-wrap justify-center gap-1">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="px-3 py-2 sm:py-1.5 text-xs rounded-md border border-ink-200 text-ink-500
                    hover:bg-ink-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Anterior
                </button>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="px-3 py-2 sm:py-1.5 text-xs rounded-md border border-ink-200 text-ink-500
                    hover:bg-ink-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Siguiente
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {showModal && (
        <EmpresaModal
          empresa={editando}
          onClose={() => { setShowModal(false); setEditando(null) }}
          onSuccess={fetchEmpresas}
        />
      )}

      {sucursalModal && (
        <SucursalModal
          empresa={sucursalModal.empresa}
          sucursal={sucursalModal.sucursal}
          onClose={() => setSucursalModal(null)}
          onSuccess={() => { setAbierta(sucursalModal.empresa.id); fetchEmpresas() }}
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
