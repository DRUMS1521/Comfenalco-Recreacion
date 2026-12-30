import { useCallback, useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import AlertBanner from './ui/AlertBanner'
import ModalOverlay from './ui/ModalOverlay'
import { BTN_CANCEL } from './ui/btnCancel'
import { getErrorMessage } from '../utils/apiError'
import ExecutivePageHeader from './ui/ExecutivePageHeader'
import ConfirmModal from './ui/ConfirmModal'
import {
  CLASE_FILA_CLICKEABLE,
  detenerPropagacion,
  manejarTeclaFila,
} from '../utils/filaClickeable'

function fmtFecha(valor) {
  if (!valor) return '—'
  try {
    return new Date(valor).toLocaleString('es-CO')
  } catch {
    return valor
  }
}

function copiar(texto) {
  return navigator.clipboard.writeText(texto)
}

export default function McpAdminView() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [filtroRol, setFiltroRol] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [crearAbierto, setCrearAbierto] = useState(false)
  const [secreto, setSecreto] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const [tokenDetalle, setTokenDetalle] = useState(null)
  const [auditDetalle, setAuditDetalle] = useState(null)
  const [rotarTarget, setRotarTarget] = useState(null)
  const [revocarTarget, setRevocarTarget] = useState(null)
  const [accionando, setAccionando] = useState(false)

  const cargar = useCallback(async () => {
    try {
      const r = await api.get('/mcp-admin/overview')
      setData(r.data)
      setError(null)
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo cargar el panel MCP'))
    }
  }, [])

  useEffect(() => { cargar() }, [cargar])

  const tokens = useMemo(() => {
    const lista = data?.tokens || []
    return lista.filter((t) => {
      if (filtroRol && t.role !== filtroRol) return false
      const q = busqueda.trim().toLowerCase()
      if (!q) return true
      return [t.name, t.user_name, t.user_username, t.role, t.token_prefix]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    })
  }, [data, filtroRol, busqueda])

  const toggleRol = async (role, enabled) => {
    try {
      await api.patch(`/mcp-admin/roles/${role}`, { enabled })
      await cargar()
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo actualizar el rol'))
    }
  }

  const rotar = async () => {
    if (!rotarTarget) return
    setAccionando(true)
    try {
      const r = await api.post(`/mcp-admin/tokens/${rotarTarget.id}/rotate`)
      setSecreto(r.data)
      setRotarTarget(null)
      setTokenDetalle(null)
      await cargar()
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo rotar el token'))
    } finally {
      setAccionando(false)
    }
  }

  const revocar = async () => {
    if (!revocarTarget) return
    setAccionando(true)
    try {
      await api.delete(`/mcp-admin/tokens/${revocarTarget.id}`)
      setRevocarTarget(null)
      setTokenDetalle(null)
      await cargar()
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo revocar el token'))
    } finally {
      setAccionando(false)
    }
  }

  if (!data && !error) {
    return <div className="p-6 text-sm text-ink-500">Cargando panel MCP…</div>
  }

  const kpis = data?.kpis || {}

  return (
    <div className="bg-[#F8FAFC] min-h-[calc(100vh-3.5rem)]" data-testid="mcp-admin">
      <ExecutivePageHeader
        kicker="Administración exclusiva de Super Admin"
        title="MCP / IA"
        subtitle="Solo el Super Admin crea, rota o revoca tokens y habilita el acceso MCP por rol."
        maxWidthClass="max-w-6xl 2xl:max-w-7xl"
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
          {[
            { label: 'MCPs activos', value: kpis.mcps_activos ?? 0 },
            { label: 'Roles habilitados', value: kpis.roles_habilitados ?? 0 },
            { label: 'Llamadas totales', value: kpis.llamadas_totales ?? 0 },
            { label: 'Servidor /mcp', value: kpis.servidor === 'activo' ? 'Activo' : 'Cerrado' },
          ].map((k) => (
            <div key={k.label} className="rounded-md border border-white/10 bg-white/5 px-3 py-2.5">
              <p className="text-[10px] uppercase tracking-wider text-slate-400">{k.label}</p>
              <p className="text-lg sm:text-2xl font-bold mt-0.5">{k.value}</p>
            </div>
          ))}
        </div>
      </ExecutivePageHeader>

      <div className="max-w-6xl 2xl:max-w-7xl mx-auto px-3 sm:px-6 -mt-6 pb-10 space-y-4">
        {error && <AlertBanner type="error">{error}</AlertBanner>}

        <section className="card-corp p-4 sm:p-5" data-testid="mcp-admin-roles">
          <h2 className="text-sm font-bold text-ink-900">Configuración por rol</h2>
          <p className="text-xs text-ink-500 mt-1">Activa o desactiva el MCP de cada rol del sistema.</p>
          <div className="mt-3 divide-y divide-ink-100">
            {(data?.roles || []).map((rol) => (
              <div key={rol.role} className="py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-ink-900">{rol.label}</p>
                  <p className="text-xs text-ink-500">{rol.description}</p>
                </div>
                <span className="text-[11px] font-medium rounded-full border border-ink-200 px-2 py-0.5 text-ink-600">
                  {rol.herramientas} herramientas · {rol.alcance}
                </span>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink-700">
                  <input
                    type="checkbox"
                    checked={Boolean(rol.enabled)}
                    onChange={(e) => toggleRol(rol.role, e.target.checked)}
                    data-testid={`mcp-role-${rol.role}`}
                  />
                  {rol.enabled ? 'Habilitado' : 'Deshabilitado'}
                </label>
              </div>
            ))}
          </div>
        </section>

        <section className="card-corp p-4 sm:p-5" data-testid="mcp-admin-tokens">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:justify-between">
            <div>
              <h2 className="text-sm font-bold text-ink-900">MCPs / Tokens creados</h2>
              <p className="text-xs text-ink-500 mt-1">El secreto completo solo se muestra al crear o rotar.</p>
            </div>
            <button
              type="button"
              onClick={() => setCrearAbierto(true)}
              className="btn-primary text-xs"
              data-testid="mcp-crear"
            >
              + Crear MCP
            </button>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 mt-3">
            <input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por nombre, usuario o prefijo"
              className="field-input flex-1 text-sm"
            />
            <select
              value={filtroRol}
              onChange={(e) => setFiltroRol(e.target.value)}
              className="field-input text-sm sm:w-52"
            >
              <option value="">Todos los roles</option>
              {(data?.roles || []).map((r) => (
                <option key={r.role} value={r.role}>{r.label}</option>
              ))}
            </select>
          </div>
          <div className="overflow-x-auto mt-3">
            <table className="min-w-full text-xs sm:text-sm">
              <thead>
                <tr className="text-left text-ink-400 border-b border-ink-100">
                  <th className="py-2 pr-3 font-semibold">Nombre</th>
                  <th className="py-2 pr-3 font-semibold">Usuario</th>
                  <th className="py-2 pr-3 font-semibold">Rol</th>
                  <th className="py-2 pr-3 font-semibold">Prefijo</th>
                  <th className="py-2 pr-3 font-semibold">Estado</th>
                  <th className="py-2 pr-3 font-semibold">Último uso</th>
                  <th className="py-2 pr-3 font-semibold">Llamadas</th>
                  <th className="py-2 font-semibold">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {tokens.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-ink-400">Aún no hay tokens MCP.</td>
                  </tr>
                )}
                {tokens.map((t) => (
                  <tr
                    key={t.id}
                    className={`border-b border-ink-50 ${CLASE_FILA_CLICKEABLE}`}
                    tabIndex={0}
                    aria-label={`Ver detalle del token ${t.name}`}
                    onClick={() => setTokenDetalle(t)}
                    onKeyDown={manejarTeclaFila(() => setTokenDetalle(t))}
                  >
                    <td className="py-2 pr-3 font-medium text-ink-800">{t.name}</td>
                    <td className="py-2 pr-3">{t.user_name || '—'}</td>
                    <td className="py-2 pr-3">{t.role_label}</td>
                    <td className="py-2 pr-3 font-mono">{t.token_prefix}…</td>
                    <td className="py-2 pr-3 capitalize">{t.estado}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{fmtFecha(t.last_used_at)}</td>
                    <td className="py-2 pr-3">{t.usage_count}</td>
                    <td className="py-2 whitespace-nowrap">
                      {t.estado === 'activo' && (
                        <>
                          <button type="button" className="text-[#1A6B3A] font-semibold mr-2" onClick={detenerPropagacion(() => setRotarTarget(t))}>Rotar</button>
                          <button type="button" className="text-red-600 font-semibold" onClick={detenerPropagacion(() => setRevocarTarget(t))}>Revocar</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card-corp p-4 sm:p-5" data-testid="mcp-admin-audit">
          <h2 className="text-sm font-bold text-ink-900">Bitácora de auditoría MCP</h2>
          <div className="overflow-x-auto mt-3">
            <table className="min-w-full text-xs sm:text-sm">
              <thead>
                <tr className="text-left text-ink-400 border-b border-ink-100">
                  <th className="py-2 pr-3 font-semibold">Fecha</th>
                  <th className="py-2 pr-3 font-semibold">Rol</th>
                  <th className="py-2 pr-3 font-semibold">Usuario</th>
                  <th className="py-2 pr-3 font-semibold">Herramienta</th>
                  <th className="py-2 font-semibold">Estado</th>
                </tr>
              </thead>
              <tbody>
                {(data?.auditoria || []).length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-ink-400">Sin llamadas registradas.</td>
                  </tr>
                )}
                {(data?.auditoria || []).map((a) => (
                  <tr
                    key={a.id}
                    className={`border-b border-ink-50 ${CLASE_FILA_CLICKEABLE}`}
                    tabIndex={0}
                    aria-label={`Ver detalle de ${a.tool_name}`}
                    onClick={() => setAuditDetalle(a)}
                    onKeyDown={manejarTeclaFila(() => setAuditDetalle(a))}
                  >
                    <td className="py-2 pr-3 whitespace-nowrap">{fmtFecha(a.created_at)}</td>
                    <td className="py-2 pr-3">{a.role || '—'}</td>
                    <td className="py-2 pr-3">{a.user_name || a.actor_email || '—'}</td>
                    <td className="py-2 pr-3 font-mono">{a.tool_name}</td>
                    <td className="py-2">{a.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {crearAbierto && (
        <CrearMcpModal
          usuarios={data?.usuarios || []}
          roles={data?.roles || []}
          guardando={guardando}
          onClose={() => setCrearAbierto(false)}
          onCreated={async (payload) => {
            setGuardando(true)
            try {
              const r = await api.post('/mcp-admin/tokens', payload)
              setCrearAbierto(false)
              setSecreto(r.data)
              await cargar()
            } catch (e) {
              setError(getErrorMessage(e, 'No se pudo crear el MCP'))
            } finally {
              setGuardando(false)
            }
          }}
        />
      )}

      {secreto && (
        <TokenSecretoModal
          data={secreto}
          onClose={() => setSecreto(null)}
        />
      )}

      {tokenDetalle && (
        <ModalOverlay onClose={() => setTokenDetalle(null)} labelledBy="mcp-token-detalle-title">
          {({ requestClose }) => (
            <div className="bg-white rounded-md border border-[#E5E7EB] w-full max-w-lg overflow-hidden" data-testid="mcp-token-detalle">
              <div className="bg-[#0F172A] px-5 py-4">
                <h2 id="mcp-token-detalle-title" className="text-white font-bold text-lg">Detalle del token</h2>
                <p className="text-slate-300 text-xs mt-0.5">{tokenDetalle.name}</p>
              </div>
              <div className="px-5 py-4 space-y-2 text-sm text-[#334155]">
                <p><span className="font-semibold text-[#0F172A]">Usuario:</span> {tokenDetalle.user_name || '—'}</p>
                <p><span className="font-semibold text-[#0F172A]">Rol:</span> {tokenDetalle.role_label}</p>
                <p><span className="font-semibold text-[#0F172A]">Prefijo:</span> {tokenDetalle.token_prefix}…</p>
                <p><span className="font-semibold text-[#0F172A]">Estado:</span> {tokenDetalle.estado}</p>
                <p><span className="font-semibold text-[#0F172A]">Último uso:</span> {fmtFecha(tokenDetalle.last_used_at)}</p>
                <p><span className="font-semibold text-[#0F172A]">Llamadas:</span> {tokenDetalle.usage_count}</p>
              </div>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between bg-[#F8FAFC] border-t border-[#E5E7EB] px-5 py-3">
                <button type="button" className={BTN_CANCEL} onClick={requestClose}>Cerrar</button>
                {tokenDetalle.estado === 'activo' && (
                  <div className="flex gap-2">
                    <button type="button" className="btn-secondary" onClick={() => setRotarTarget(tokenDetalle)}>Rotar</button>
                    <button type="button" className="btn-danger-solid" onClick={() => setRevocarTarget(tokenDetalle)}>Revocar</button>
                  </div>
                )}
              </div>
            </div>
          )}
        </ModalOverlay>
      )}

      {auditDetalle && (
        <ModalOverlay onClose={() => setAuditDetalle(null)} labelledBy="mcp-audit-detalle-title">
          {({ requestClose }) => (
            <div className="bg-white rounded-md border border-[#E5E7EB] w-full max-w-lg overflow-hidden" data-testid="mcp-audit-detalle">
              <div className="bg-[#0F172A] px-5 py-4">
                <h2 id="mcp-audit-detalle-title" className="text-white font-bold text-lg">Detalle de auditoría</h2>
              </div>
              <div className="px-5 py-4 space-y-2 text-sm text-[#334155]">
                <p><span className="font-semibold text-[#0F172A]">Fecha:</span> {fmtFecha(auditDetalle.created_at)}</p>
                <p><span className="font-semibold text-[#0F172A]">Rol:</span> {auditDetalle.role || '—'}</p>
                <p><span className="font-semibold text-[#0F172A]">Usuario:</span> {auditDetalle.user_name || auditDetalle.actor_email || '—'}</p>
                <p><span className="font-semibold text-[#0F172A]">Herramienta:</span> {auditDetalle.tool_name}</p>
                <p><span className="font-semibold text-[#0F172A]">Estado:</span> {auditDetalle.status}</p>
              </div>
              <div className="bg-[#F8FAFC] border-t border-[#E5E7EB] px-5 py-3">
                <button type="button" className={BTN_CANCEL} onClick={requestClose}>Cerrar</button>
              </div>
            </div>
          )}
        </ModalOverlay>
      )}

      {rotarTarget && (
        <ConfirmModal
          title="Rotar token MCP"
          message={`¿Rotar el token ${rotarTarget.name}? El secreto actual dejará de funcionar.`}
          confirmLabel="Rotar"
          tone="danger"
          loading={accionando}
          onConfirm={rotar}
          onClose={() => { if (!accionando) setRotarTarget(null) }}
        />
      )}

      {revocarTarget && (
        <ConfirmModal
          title="Revocar token MCP"
          message={`¿Revocar el token ${revocarTarget.name}? Esta acción no se puede deshacer.`}
          confirmLabel="Revocar"
          tone="danger"
          loading={accionando}
          onConfirm={revocar}
          onClose={() => { if (!accionando) setRevocarTarget(null) }}
        />
      )}
    </div>
  )
}

function CrearMcpModal({ usuarios, roles, onClose, onCreated, guardando }) {
  const [name, setName] = useState('')
  const [userId, setUserId] = useState('')
  const usuario = usuarios.find((u) => String(u.id) === String(userId))

  return (
    <ModalOverlay onClose={onClose} isSubmitting={guardando} labelledBy="crear-mcp-title">
      <div className="bg-white rounded-md border border-[#E5E7EB] w-full max-w-lg max-h-[90dvh] overflow-hidden flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="bg-[#0F172A] px-5 py-4 shrink-0">
          <h2 id="crear-mcp-title" className="text-white font-bold text-lg">Crear MCP</h2>
          <p className="text-slate-300 text-xs mt-0.5">El token se mostrará una sola vez después de crearlo.</p>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Nombre</label>
              <input className="field-input w-full mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="MCP Jennifer - Admin Recreación" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Usuario</label>
              <select className="field-input w-full mt-1" value={userId} onChange={(e) => setUserId(e.target.value)}>
                <option value="">Selecciona un usuario</option>
                {usuarios.filter((u) => u.is_active).map((u) => (
                  <option key={u.id} value={u.id}>{u.full_name || u.username} · {u.role_label}</option>
                ))}
              </select>
            </div>
          </div>
          {usuario && (
            <p className="text-xs text-ink-500 mt-3">
              Rol del token: <strong>{usuario.role_label}</strong>
              {roles.find((r) => r.role === usuario.role && !r.enabled) ? ' · este rol está deshabilitado; actívalo para que el token funcione.' : ''}
            </p>
          )}
        </div>
        <div className="shrink-0 bg-[#F8FAFC] border-t border-[#E5E7EB] px-5 py-3">
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <button type="button" className={BTN_CANCEL} onClick={onClose}>Cancelar</button>
            <button
              type="button"
              className="btn-primary"
              disabled={!name.trim() || !usuario || guardando}
              onClick={() => onCreated({ name: name.trim(), role: usuario.role, user_id: usuario.id })}
            >
              Crear y mostrar token
            </button>
          </div>
        </div>
      </div>
    </ModalOverlay>
  )
}

function TokenSecretoModal({ data, onClose }) {
  const [copiado, setCopiado] = useState('')
  const json = JSON.stringify({
    mcpServers: {
      comfenalco: {
        url: 'https://comfenalco.colombia-shop.online/mcp',
        headers: { Authorization: `Bearer ${data.token}` },
      },
    },
  }, null, 2)

  const marcar = (clave) => {
    setCopiado(clave)
    setTimeout(() => setCopiado(''), 1600)
  }

  return (
    <ModalOverlay onClose={onClose} labelledBy="token-secreto-title">
      <div className="bg-white rounded-md border border-[#E5E7EB] w-full max-w-lg max-h-[90dvh] overflow-hidden flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="bg-[#0F172A] px-5 py-4 shrink-0">
          <h2 id="token-secreto-title" className="text-white font-bold text-lg">Token creado</h2>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-5">
          <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 border-l-4 border-l-amber-500 rounded-md px-3 py-2">
            Copia este token ahora. No se volverá a mostrar.
          </p>
          <pre className="mt-3 bg-[#0F172A] text-slate-100 text-xs rounded-md p-3 overflow-x-auto" data-testid="mcp-token-once">
            {data.token}
          </pre>
          <div className="flex flex-wrap gap-2 mt-3">
            <button type="button" className="btn-primary text-xs" onClick={() => copiar(data.token).then(() => marcar('token'))}>
              {copiado === 'token' ? 'Copiado' : 'Copiar token'}
            </button>
            <button type="button" className="btn-secondary text-xs" onClick={() => copiar(json).then(() => marcar('json'))}>
              {copiado === 'json' ? 'JSON copiado' : 'Copiar JSON de conexión'}
            </button>
          </div>
        </div>
        <div className="shrink-0 bg-[#F8FAFC] border-t border-[#E5E7EB] px-5 py-3">
          <div className="flex sm:justify-between">
            <button type="button" className="btn-secondary" onClick={onClose}>Cerrar</button>
          </div>
        </div>
      </div>
    </ModalOverlay>
  )
}
