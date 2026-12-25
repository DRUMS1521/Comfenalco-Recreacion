import { useEffect, useMemo, useState } from 'react'
import api from '../services/api'
import AlertBanner from './ui/AlertBanner'
import { getErrorMessage } from '../utils/apiError'
import { useVistaPanelOpcional } from '../contexts/VistaPanelContext'

const TABS = [
  { key: 'grok', label: 'Grok Bot' },
  { key: 'claude', label: 'Claude Desktop' },
  { key: 'cursor', label: 'Cursor' },
]

const PASOS = {
  grok: [
    'Pídele al Super Admin el token de tu MCP. Solo se muestra una vez.',
    'Abre Grok Bot y entra a la configuración de servidores MCP.',
    'Pega el JSON de abajo y reemplaza <TOKEN> por el token que te entregaron.',
    'Guarda y pide a Grok que liste las herramientas de Comfenalco. Solo verá las de tu rol.',
  ],
  claude: [
    'Pídele al Super Admin el token de tu MCP. Solo se muestra una vez.',
    'Abre Claude Desktop → Settings → Developer → Edit Config.',
    'Pega el JSON de abajo en el archivo de configuración y cambia <TOKEN> por tu token.',
    'Cierra y vuelve a abrir Claude Desktop. En el chat, las herramientas de Comfenalco deben aparecer.',
  ],
  cursor: [
    'Pídele al Super Admin el token de tu MCP. Solo se muestra una vez.',
    'En Cursor abre Settings → MCP, o edita el archivo mcp.json.',
    'Pega el JSON de abajo y reemplaza <TOKEN> por el token que te entregaron.',
    'Guarda. En el chat de Cursor deberías ver las herramientas de tu rol listas para usar.',
  ],
}

function copiar(texto, setCopiado) {
  navigator.clipboard.writeText(texto).then(() => {
    setCopiado(true)
    setTimeout(() => setCopiado(false), 1800)
  }).catch(() => {})
}

export default function McpGuideView() {
  const panel = useVistaPanelOpcional()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [tab, setTab] = useState(() => panel?.estado.guia || 'grok')
  const [copiado, setCopiado] = useState(false)

  useEffect(() => {
    if (panel?.tab === 'mcp-guia' && panel.estado.guia) setTab(panel.estado.guia)
  }, [panel, panel?.tab, panel?.estado.guia])

  const elegirGuia = (siguiente) => {
    setTab(siguiente)
    panel?.navegar({ vista: 'mcp-guia', guia: siguiente })
  }

  useEffect(() => {
    let vivo = true
    api.get('/mcp-admin/my-guide')
      .then((r) => { if (vivo) setData(r.data) })
      .catch((e) => { if (vivo) setError(getErrorMessage(e, 'No se pudo cargar tu guía MCP')) })
    return () => { vivo = false }
  }, [])

  const json = useMemo(() => {
    if (!data?.snippets?.[tab]) return ''
    return JSON.stringify(data.snippets[tab], null, 2)
  }, [data, tab])

  if (error) {
    return (
      <div className="p-4 sm:p-6">
        <AlertBanner type="error">{error}</AlertBanner>
      </div>
    )
  }

  if (!data) {
    return <div className="p-6 text-sm text-ink-500">Cargando tu conexión MCP…</div>
  }

  const activo = data.estado === 'activo'

  return (
    <div className="bg-[#F8FAFC] min-h-[calc(100vh-3.5rem)]" data-testid="mcp-guide">
      <header className="bg-[#0F172A] text-white px-3 sm:px-6 pt-4 pb-10 sm:pt-6 sm:pb-14">
        <div className="max-w-6xl 2xl:max-w-7xl mx-auto">
          <p className="text-xs sm:text-sm text-slate-300">Conexión con tu cliente de IA</p>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <h1 className="text-xl sm:text-3xl font-bold tracking-tight">Conectar mi IA (MCP)</h1>
            <span className="inline-flex items-center rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-slate-100">
              {data.role_label}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-2">{data.alcance}</p>
        </div>
      </header>

      <div className="max-w-6xl 2xl:max-w-7xl mx-auto px-3 sm:px-6 -mt-6 pb-10 space-y-4">
        <div className={`card-corp p-4 sm:p-5 border-l-4 ${activo ? 'border-l-[#16A34A]' : 'border-l-[#D97706]'}`}>
          <p className="text-[11px] uppercase tracking-wider text-ink-400 font-semibold">Estado de tu MCP</p>
          <p className="text-base sm:text-lg font-semibold text-ink-900 mt-1" data-testid="mcp-guide-status">
            {data.estado_label}
          </p>
          {data.token && (
            <p className="text-xs text-ink-500 mt-1">
              {data.token.name} · último uso {data.token.last_used_at ? new Date(data.token.last_used_at).toLocaleString('es-CO') : 'aún no se ha usado'}
            </p>
          )}
        </div>

        <section className="card-corp p-4 sm:p-5">
          <h2 className="text-sm font-bold text-ink-900">Herramientas que tu IA puede usar</h2>
          <p className="text-xs text-ink-500 mt-1">{data.nota_aislamiento}</p>
          <div className="flex flex-wrap gap-2 mt-3">
            {data.herramientas.map((h) => (
              <span
                key={h.name}
                title={h.description}
                className="inline-flex flex-col rounded-md border border-[#BBF7D0] bg-[#ECFDF5] px-2.5 py-1.5"
              >
                <span className="text-xs font-semibold text-[#166534]">{h.name}</span>
                <span className="text-[11px] text-[#3F6212] max-w-[220px]">{h.description}</span>
              </span>
            ))}
          </div>
        </section>

        <section className="card-corp p-4 sm:p-5">
          <h2 className="text-sm font-bold text-ink-900">Instructivo paso a paso</h2>
          <p className="text-xs text-ink-500 mt-1">
            Endpoint: <span className="font-mono text-ink-700">{data.endpoint}</span>
          </p>
          <div className="flex flex-wrap gap-1 mt-3" data-testid="mcp-guide-tabs">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => elegirGuia(t.key)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                  tab === t.key ? 'bg-[#1A6B3A] text-white' : 'bg-ink-50 text-ink-600 hover:bg-ink-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <ol className="mt-4 space-y-2 list-decimal list-inside text-sm text-ink-700">
            {PASOS[tab].map((paso) => <li key={paso}>{paso}</li>)}
          </ol>
          <div className="mt-4 relative">
            <pre className="bg-[#0F172A] text-slate-100 text-[11px] sm:text-xs rounded-md p-3 overflow-x-auto" data-testid="mcp-guide-json">
              {json}
            </pre>
            <button
              type="button"
              onClick={() => copiar(json, setCopiado)}
              className="absolute top-2 right-2 btn-ghost text-[11px] bg-white/90"
            >
              {copiado ? 'Copiado' : 'Copiar'}
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
