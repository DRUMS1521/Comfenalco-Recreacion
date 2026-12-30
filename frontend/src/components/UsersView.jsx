import { useState, useEffect, useMemo } from 'react'
import api from '../services/api'
import { notify } from '../utils/notify'
import useAuth from '../hooks/useAuth'
import ExecutivePageHeader from './ui/ExecutivePageHeader'
import UserModal from './UserModal'
import ConfirmModal from './ui/ConfirmModal'
import ComfenalcoLoader from './ui/ComfenalcoLoader'
import {
  CLASE_FILA_CLICKEABLE,
  CLASE_TARJETA_CLICKEABLE,
  detenerPropagacion,
  manejarTeclaFila,
} from '../utils/filaClickeable'
import {
  enriquecerUsuario,
  esPromotor,
  esRecreador,
  estiloRol,
  getInitials,
  ordenarRoles,
} from '../utils/userDirectory'

const PAGE_SIZE = 10

function PinIcon({ className = 'w-3 h-3' }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  )
}

function EstadoPill({ activo }) {
  return activo ? (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#166534]">
      <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
      Activo
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-[11px] font-semibold text-[#B91C1C]">
      <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
      Inactivo
    </span>
  )
}

function AccionesUsuario({ user, esYo, onToggle }) {
  if (esYo) {
    return <span className="text-[11px] font-medium text-[#94A3B8]">Tu cuenta</span>
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={detenerPropagacion(() => onToggle(user))}
        data-testid={`btn-toggle-usuario-${user.id}`}
        className={`inline-flex items-center rounded-md border px-2.5 py-1.5 text-[11px] font-semibold ${
          user.is_active
            ? 'border-[#FECACA] bg-white text-[#B91C1C] hover:bg-[#FEF2F2]'
            : 'border-[#BBF7D0] bg-white text-[#166534] hover:bg-[#ECFDF5]'
        }`}
      >
        {user.is_active ? 'Desactivar' : 'Activar'}
      </button>
    </div>
  )
}

export default function UsersView() {
  const { user: currentUser } = useAuth()
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState('')
  const [filterRol, setFilterRol] = useState('')
  const [filterSede, setFilterSede] = useState('')
  const [filterEstado, setFilterEstado] = useState('activos')
  const [page, setPage] = useState(1)
  const [modalUser, setModalUser] = useState(undefined)
  const [toggleTarget, setToggleTarget] = useState(null)
  const [toggling, setToggling] = useState(false)
  const [saving, setSaving] = useState(false)

  const fetchUsers = async ({ silent } = {}) => {
    if (silent) setRefreshing(true)
    try {
      const { data } = await api.get('/users/')
      setUsers(Array.isArray(data) ? data : [])
    } catch (err) {
      notify.apiError(err, 'No se pudieron cargar los usuarios')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => { fetchUsers() }, [])

  const enriched = useMemo(() => users.map(enriquecerUsuario), [users])

  const kpis = useMemo(() => {
    const total = enriched.length
    const activos = enriched.filter((u) => u.is_active)
    const inactivos = total - activos.length
    const promotoresActivos = activos.filter((u) => esPromotor(u, u))
    const recreadoresActivos = activos.filter((u) => esRecreador(u, u)).length
    const sedesCount = {}
    promotoresActivos.forEach((u) => {
      if (!u.sede) return
      sedesCount[u.sede] = (sedesCount[u.sede] || 0) + 1
    })
    const sedes = Object.keys(sedesCount)
    const sedePrincipal = sedes.sort((a, b) => sedesCount[b] - sedesCount[a] || a.localeCompare(b, 'es'))[0] || null
    return {
      total,
      activos: activos.length,
      inactivos,
      pctActivos: total ? Math.round((activos.length / total) * 100) : 0,
      promotores: promotoresActivos.length,
      sedesPromotor: sedes.length,
      sedePrincipal,
      sedePrincipalCount: sedePrincipal ? sedesCount[sedePrincipal] : 0,
      recreadores: recreadoresActivos,
    }
  }, [enriched])

  const rolesDisponibles = useMemo(() => {
    const set = new Set(enriched.map((u) => u.rolBase).filter(Boolean))
    return ordenarRoles([...set])
  }, [enriched])

  const sedesDisponibles = useMemo(() => {
    const set = new Set(enriched.map((u) => u.sede).filter(Boolean))
    return [...set].sort((a, b) => a.localeCompare(b, 'es'))
  }, [enriched])

  const conteoEstado = useMemo(() => ({
    activos: enriched.filter((u) => u.is_active).length,
    inactivos: enriched.filter((u) => !u.is_active).length,
    todos: enriched.length,
  }), [enriched])

  const filteredUsers = useMemo(() => {
    let list = enriched
    if (filterEstado === 'activos') list = list.filter((u) => u.is_active)
    if (filterEstado === 'inactivos') list = list.filter((u) => !u.is_active)
    if (filterRol) list = list.filter((u) => u.rolBase === filterRol)
    if (filterSede) list = list.filter((u) => u.sede === filterSede)
    if (search.trim()) {
      const q = search.toLowerCase()
      list = list.filter((u) =>
        u.full_name?.toLowerCase().includes(q) ||
        u.username?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.rolBase?.toLowerCase().includes(q) ||
        u.sede?.toLowerCase().includes(q) ||
        u.cargo?.toLowerCase().includes(q)
      )
    }
    return list
  }, [enriched, filterEstado, filterRol, filterSede, search])

  useEffect(() => { setPage(1) }, [search, filterRol, filterSede, filterEstado])

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE))
  const pageSafe = Math.min(page, totalPages)
  const pageItems = filteredUsers.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE)
  const mostrandoDesde = filteredUsers.length === 0 ? 0 : (pageSafe - 1) * PAGE_SIZE + 1
  const mostrandoHasta = Math.min(pageSafe * PAGE_SIZE, filteredUsers.length)

  const handleSave = async (payload) => {
    setSaving(true)
    try {
      if (modalUser) {
        const { data } = await api.patch(`/users/${modalUser.id}`, payload)
        setUsers((prev) => prev.map((u) => u.id === data.id ? data : u))
        notify.success('Usuario actualizado')
      } else {
        const { data } = await api.post('/users/', payload)
        setUsers((prev) => [...prev, data])
        notify.success('Usuario creado exitosamente')
      }
      setModalUser(undefined)
    } catch (err) {
      notify.apiError(err, 'No se pudo guardar el usuario')
    } finally {
      setSaving(false)
    }
  }

  const handleToggleActive = async () => {
    if (!toggleTarget) return
    setToggling(true)
    try {
      const { data } = await api.patch(`/users/${toggleTarget.id}/toggle-active`)
      setUsers((prev) => prev.map((u) => u.id === data.id ? data : u))
      notify.success(data.is_active ? `${data.full_name} activado` : `${data.full_name} desactivado`)
      setToggleTarget(null)
    } catch (err) {
      notify.apiError(err, 'No se pudo cambiar el estado del usuario')
    } finally {
      setToggling(false)
    }
  }

  const verInactivos = () => {
    setFilterEstado('inactivos')
    setFilterRol('')
    setFilterSede('')
    setSearch('')
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 bg-[#F8FAFC] min-h-[calc(100vh-3.5rem)]">
        <ComfenalcoLoader size="md" label="Cargando usuarios…" />
      </div>
    )
  }

  return (
    <div className="bg-[#F8FAFC] min-h-[calc(100vh-3.5rem)]" data-testid="users-panel">
      <ExecutivePageHeader
        title="Gestión de Usuarios"
        subtitle="Administra accesos, roles y sedes del equipo de Recreación y Comercial."
        maxWidthClass="max-w-6xl 2xl:max-w-7xl"
        actions={(
          <>
            <button
              type="button"
              onClick={() => fetchUsers({ silent: true })}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/10 px-2.5 py-1.5 sm:px-3 text-[11px] sm:text-xs font-semibold uppercase tracking-wide hover:bg-white/15 disabled:opacity-60"
            >
              {refreshing ? 'Actualizando…' : 'Actualizar'}
            </button>
            <button
              type="button"
              onClick={() => setModalUser(null)}
              data-testid="btn-nuevo-usuario"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#1A6B3A] hover:bg-[#14532D] px-2.5 py-1.5 sm:px-3.5 text-[11px] sm:text-xs font-semibold text-white"
            >
              + Nuevo Usuario
            </button>
          </>
        )}
      />

      <div className="relative z-10 max-w-6xl 2xl:max-w-7xl mx-auto px-3 sm:px-6 -mt-10 sm:-mt-12 pb-16 space-y-3 sm:space-y-4">
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3" data-testid="users-kpis">
          <article
            className="kpi-card relative text-left border border-white/20 rounded-xl p-3 sm:p-4 text-white shadow-lg shadow-green-600/20"
            style={{ background: 'linear-gradient(135deg, #16A34A 0%, #15803D 100%)' }}
          >
            <p className="text-[11px] sm:text-xs font-semibold text-white/95">Usuarios activos</p>
            <p className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white mt-1 leading-none" data-testid="kpi-activos">{kpis.activos}</p>
            <span className="inline-flex mt-1.5 rounded-full bg-white/20 text-white border border-white/25 px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-medium">
              {kpis.pctActivos}% del total
            </span>
          </article>

          <article
            className="kpi-card relative text-left border border-white/20 rounded-xl p-3 sm:p-4 text-white shadow-lg shadow-orange-500/20"
            style={{ background: 'linear-gradient(135deg, #F59E0B 0%, #EA580C 100%)' }}
          >
            <p className="text-[11px] sm:text-xs font-semibold text-white/95">Promotores</p>
            <p className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white mt-1 leading-none" data-testid="kpi-promotores">{kpis.promotores}</p>
            <p className="text-[10px] sm:text-[11px] text-white/90 mt-1 leading-tight">
              {kpis.sedesPromotor} sede{kpis.sedesPromotor !== 1 ? 's' : ''} / regional{kpis.sedesPromotor !== 1 ? 'es' : ''}
            </p>
            {kpis.sedePrincipal && (
              <span className="inline-flex mt-1.5 rounded-full bg-white/20 text-white border border-white/25 px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-medium">
                {kpis.sedePrincipal} {kpis.sedePrincipalCount}
              </span>
            )}
          </article>

          <article
            className="kpi-card relative text-left border border-white/20 rounded-xl p-3 sm:p-4 text-white shadow-lg shadow-blue-600/20"
            style={{ background: 'linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)' }}
          >
            <p className="text-[11px] sm:text-xs font-semibold text-white/95">Recreadores</p>
            <p className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white mt-1 leading-none" data-testid="kpi-recreadores">{kpis.recreadores}</p>
            <p className="text-[10px] sm:text-[11px] text-white/90 mt-1">Activos en operación</p>
          </article>

          <button
            type="button"
            onClick={verInactivos}
            data-testid="kpi-inactivos"
            aria-pressed={filterEstado === 'inactivos'}
            className={`kpi-card relative text-left border rounded-xl p-3 sm:p-4 text-white shadow-lg shadow-red-600/20 transition-transform duration-150 hover:-translate-y-0.5 hover:ring-2 hover:ring-white/40 ${
              filterEstado === 'inactivos'
                ? 'ring-2 ring-white/90 ring-offset-2 ring-offset-slate-900/10 border-white/70'
                : 'border-white/20'
            }`}
            style={{ background: 'linear-gradient(135deg, #DC2626 0%, #B91C1C 100%)' }}
          >
            <p className="text-[11px] sm:text-xs font-semibold text-white/95">Inactivos</p>
            <p className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white mt-1 leading-none">{kpis.inactivos}</p>
            <span className="inline-flex mt-1.5 rounded-full bg-white/20 text-white border border-white/25 px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-medium">
              Sin acceso
            </span>
          </button>
        </div>

        <section className="bg-white border border-[#E5E7EB] rounded-xl p-3 sm:p-4" data-testid="users-filters">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center w-full">
            <div className="relative flex-1 min-w-0 w-full">
              <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#94A3B8]"
                fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nombre, usuario o correo..."
                data-testid="users-search"
                className="field-input pl-8 py-2 text-sm w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 w-full lg:flex lg:w-auto lg:shrink-0">
              <label className="min-w-0 lg:w-[200px]">
                <span className="sr-only">Rol</span>
                <select
                  value={filterRol}
                  onChange={(e) => setFilterRol(e.target.value)}
                  data-testid="filter-rol"
                  className="field-select py-2 text-sm w-full"
                >
                  <option value="">Rol: Todos</option>
                  {rolesDisponibles.map((rol) => (
                    <option key={rol} value={rol}>{rol}</option>
                  ))}
                </select>
              </label>
              <label className="min-w-0 lg:w-[190px]">
                <span className="sr-only">Sede / Regional</span>
                <select
                  value={filterSede}
                  onChange={(e) => setFilterSede(e.target.value)}
                  data-testid="filter-sede"
                  className="field-select py-2 text-sm w-full"
                >
                  <option value="">Sede: Todas</option>
                  {sedesDisponibles.map((sede) => (
                    <option key={sede} value={sede}>{sede}</option>
                  ))}
                </select>
              </label>
            </div>

            <div
              className="inline-flex w-full lg:w-auto rounded-md border border-[#E5E7EB] bg-[#F8FAFC] p-0.5"
              data-testid="filter-estado"
              role="tablist"
              aria-label="Estado"
            >
              {[
                { key: 'activos', label: 'Activos' },
                { key: 'inactivos', label: 'Inactivos' },
                { key: 'todos', label: 'Todos' },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  role="tab"
                  aria-selected={filterEstado === opt.key}
                  onClick={() => setFilterEstado(opt.key)}
                  className={`flex-1 lg:flex-none px-2.5 py-1.5 rounded text-[11px] sm:text-xs font-semibold transition-colors ${
                    filterEstado === opt.key
                      ? 'bg-[#0B1526] text-white'
                      : 'text-[#475569] hover:bg-white'
                  }`}
                >
                  {opt.label} ({conteoEstado[opt.key]})
                </button>
              ))}
            </div>
          </div>
        </section>

        {filteredUsers.length === 0 ? (
          <div className="bg-white border border-[#E5E7EB] rounded-xl text-center py-14 px-4">
            <p className="text-sm font-medium text-[#334155]">
              {search ? `Sin resultados para "${search}"` : 'No hay usuarios en este filtro'}
            </p>
            <p className="text-xs text-[#64748B] mt-1">
              Ajusta el rol, la sede o el estado para ver más resultados.
            </p>
          </div>
        ) : (
          <>
            <div className="hidden md:block bg-white border border-[#E5E7EB] rounded-xl overflow-hidden" data-testid="users-table">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F8FAFC]">
                    {['Usuario', 'Rol y sede', 'Correo', 'Estado', 'Acciones'].map((col) => (
                      <th key={col} className="px-4 py-3 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {pageItems.map((u) => {
                    const estilo = estiloRol(u.rolBase)
                    const esYo = currentUser?.username === u.username || currentUser?.id === u.id || currentUser?.user_id === u.id
                    return (
                      <tr
                        key={u.id}
                        data-testid={`usuario-fila-${u.id}`}
                        tabIndex={0}
                        aria-label={`Abrir usuario ${u.full_name || u.username}`}
                        onClick={() => setModalUser(u)}
                        onKeyDown={manejarTeclaFila(() => setModalUser(u))}
                        className={`${CLASE_FILA_CLICKEABLE} ${!u.is_active ? 'bg-[#FCFCFD]' : ''}`}
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 font-bold text-xs ${estilo.avatar}`}>
                              {getInitials(u.full_name || u.username)}
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-sm text-[#111827] truncate">{u.full_name || u.username}</p>
                              <p className="text-xs text-[#64748B] truncate">@{u.username}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${estilo.badge}`}>
                              {u.rolBase}
                            </span>
                            {u.sede && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-[#64748B]">
                                <PinIcon />
                                {u.sede}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm text-[#475569] max-w-[220px] truncate">{u.email}</td>
                        <td className="px-4 py-3"><EstadoPill activo={u.is_active} /></td>
                        <td className="px-4 py-3">
                          <AccionesUsuario
                            user={u}
                            esYo={esYo}
                            onToggle={setToggleTarget}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden space-y-2.5" data-testid="users-cards">
              {pageItems.map((u) => {
                const estilo = estiloRol(u.rolBase)
                const esYo = currentUser?.username === u.username || currentUser?.id === u.id || currentUser?.user_id === u.id
                return (
                  <article
                    key={u.id}
                    data-testid={`usuario-tarjeta-${u.id}`}
                    tabIndex={0}
                    aria-label={`Abrir usuario ${u.full_name || u.username}`}
                    onClick={() => setModalUser(u)}
                    onKeyDown={manejarTeclaFila(() => setModalUser(u))}
                    className={`bg-white border border-[#E5E7EB] rounded-xl p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${CLASE_TARJETA_CLICKEABLE}`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 font-bold text-xs ${estilo.avatar}`}>
                        {getInitials(u.full_name || u.username)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-[#111827] truncate">{u.full_name || u.username}</p>
                            <p className="text-xs text-[#64748B] truncate">@{u.username}</p>
                          </div>
                          <EstadoPill activo={u.is_active} />
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-2">
                          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${estilo.badge}`}>
                            {u.rolBase}
                          </span>
                          {u.sede && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-[#64748B]">
                              <PinIcon />
                              {u.sede}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#475569] mt-1.5 truncate">{u.email}</p>
                        <div className="mt-2.5">
                          <AccionesUsuario
                            user={u}
                            esYo={esYo}
                            onToggle={setToggleTarget}
                          />
                        </div>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          </>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-1" data-testid="users-pagination">
          <p className="text-xs text-[#64748B]">
            Mostrando {mostrandoDesde}–{mostrandoHasta} de {filteredUsers.length} usuarios
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={pageSafe <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155] disabled:opacity-40"
            >
              Anterior
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .filter((n) => n === 1 || n === totalPages || Math.abs(n - pageSafe) <= 1)
              .reduce((acc, n, idx, arr) => {
                if (idx > 0 && n - arr[idx - 1] > 1) acc.push('…')
                acc.push(n)
                return acc
              }, [])
              .map((n, idx) => (
                n === '…' ? (
                  <span key={`e-${idx}`} className="px-1 text-xs text-[#94A3B8]">…</span>
                ) : (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPage(n)}
                    className={`min-w-[32px] rounded-md border px-2 py-1.5 text-xs font-semibold ${
                      n === pageSafe
                        ? 'border-[#0B1526] bg-[#0B1526] text-white'
                        : 'border-[#E5E7EB] bg-white text-[#334155]'
                    }`}
                  >
                    {n}
                  </button>
                )
              ))}
            <button
              type="button"
              disabled={pageSafe >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155] disabled:opacity-40"
            >
              Siguiente
            </button>
          </div>
        </div>
      </div>

      {modalUser !== undefined && (
        <UserModal
          user={modalUser}
          onClose={() => setModalUser(undefined)}
          onSave={handleSave}
          saving={saving}
          soloLectura={Boolean(
            modalUser
            && (currentUser?.username === modalUser.username
              || currentUser?.id === modalUser.id
              || currentUser?.user_id === modalUser.id)
          )}
          gestores={users.filter((u) => u.cargo === 'Gestor Comercial' || u.is_gestor)}
        />
      )}

      {toggleTarget && (
        <ConfirmModal
          title={toggleTarget.is_active ? 'Desactivar usuario' : 'Activar usuario'}
          message={
            toggleTarget.is_active
              ? `¿Desactivar a ${toggleTarget.full_name || toggleTarget.username}? Dejará de poder ingresar hasta que lo reactives.`
              : `¿Activar a ${toggleTarget.full_name || toggleTarget.username}? Recuperará el acceso a la plataforma.`
          }
          confirmLabel={toggleTarget.is_active ? 'Desactivar' : 'Activar'}
          tone={toggleTarget.is_active ? 'danger' : 'primary'}
          loading={toggling}
          onConfirm={handleToggleActive}
          onClose={() => { if (!toggling) setToggleTarget(null) }}
        />
      )}
    </div>
  )
}
