import ModalOverlay from './ui/ModalOverlay'

const ESTADO_CLS = {
  aprobado:  'bg-emerald-50 text-emerald-700 border-emerald-200',
  pendiente: 'bg-yellow-50 text-yellow-700 border-yellow-200',
  rechazado: 'bg-red-50 text-red-700 border-red-200',
}

function estadoClase(estado) {
  const key = (estado || '').trim().toLowerCase()
  return ESTADO_CLS[key] || 'bg-ink-50 text-ink-600 border-ink-200'
}

function Campo({ label, value, full }) {
  return (
    <div className={full ? 'sm:col-span-2' : ''}>
      <p className="text-[11px] text-slate-500 uppercase tracking-wide font-semibold mb-1">{label}</p>
      <p className="text-sm text-ink-800 break-words">
        {value ?? <span className="text-ink-300 italic">No disponible en Argus</span>}
      </p>
    </div>
  )
}

export default function ViaticoDetailModal({ viatico, onClose }) {
  if (!viatico) return null
  return (
    <ModalOverlay onClose={onClose}>
      {({ requestClose }) => (
      <div className="bg-white rounded-md border border-[#E5E7EB] w-full max-w-lg overflow-hidden max-h-[90dvh] flex flex-col" data-testid="viatico-detail-modal">
        <div className="bg-[#0F172A] border-b-2 border-[#1A6B3A] px-5 py-4 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-white font-bold text-base">Detalle del viático</h3>
            <p className="text-ink-300 text-xs mt-0.5 font-mono">Código {viatico.codigo}</p>
          </div>
          <button onClick={requestClose} className="text-ink-300 hover:text-white p-2 sm:p-1 -m-1 rounded-md hover:bg-white/10 transition-colors">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex-1 min-h-0 p-5 space-y-4 overflow-y-auto overflow-x-hidden overscroll-contain">
          <div className="flex items-center justify-between gap-3">
            <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-semibold border ${estadoClase(viatico.estado)}`}>
              {viatico.estado}
            </span>
            <span className={`text-xs font-semibold ${viatico.legalizado ? 'text-emerald-600' : 'text-ink-400'}`}>
              {viatico.legalizado ? 'Legalizado' : 'Sin legalizar'}
            </span>
          </div>

          <div className="rounded-md border border-[#E5E7EB] bg-[#F8FAFC] p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Campo label="Motivo" value={viatico.motivo} full />
            <Campo label="Fecha inicio" value={viatico.fecha_inicio} />
            <Campo label="Fecha fin" value={viatico.fecha_fin} />
            <Campo label="Ciudad origen" value={viatico.ciudad_origen} />
            <Campo label="Ciudad destino" value={viatico.ciudad_destino} />
            <Campo label="Días" value={viatico.numero_dias} />
            <Campo label="N.° resolución" value={viatico.numero_resolucion} />
            <Campo label="Hotel" value={viatico.hotel} />
            <Campo
              label="Valor total"
              value={viatico.valor_total != null ? `$ ${Number(viatico.valor_total).toLocaleString('es-CO')}` : null}
            />
            <Campo label="Comisión / detalle" value={viatico.descripcion_comision} full />
          </div>

          <p className="text-xs text-ink-400">
            Los campos marcados como "No disponible" no vienen en el resumen de esta página.
            {viatico.url_detalle && ' Para verlos, abre el detalle completo en Argus (necesitas tener sesión activa ahí en este navegador).'}
          </p>
        </div>

        <div className="shrink-0 bg-[#F8FAFC] border-t border-[#E5E7EB] px-5 py-3">
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <button type="button" onClick={requestClose} className="btn-secondary">Cerrar</button>
            {viatico.url_detalle && (
              <a
                href={viatico.url_detalle}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary justify-center"
              >
                Ver detalle completo en Argus
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                </svg>
              </a>
            )}
          </div>
        </div>
      </div>
      )}
    </ModalOverlay>
  )
}
