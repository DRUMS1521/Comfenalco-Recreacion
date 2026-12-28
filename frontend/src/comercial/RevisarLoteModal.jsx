import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import api from '../services/api'
import { getErrorMessage } from '../utils/apiError'
import { formatHora } from '../utils/timeFormat'
import { formatFechaLarga } from './fechas'
import ModalOverlay from '../components/ui/ModalOverlay'
import { BTN_CANCEL } from '../components/ui/btnCancel'
import { agruparFechasPorMes, etiquetaMes } from '../utils/recurrenciaMasiva'

export default function RevisarLoteModal({ loteId, onClose, onSuccess }) {
  const [lote, setLote] = useState(null)
  const [excluidas, setExcluidas] = useState([])
  const [paso, setPaso] = useState(1)
  const [accion, setAccion] = useState('aprobar')
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    api.get(`/lotes/${loteId}`)
      .then(({ data }) => setLote(data))
      .catch((e) => setError(getErrorMessage(e, 'No se pudo cargar el lote')))
  }, [loteId])

  const pendientes = useMemo(
    () => (lote?.fechas || []).filter((f) => f.estado === 'en validacion comercial'),
    [lote],
  )
  const grupos = agruparFechasPorMes(pendientes)
  const aAprobar = pendientes.filter((f) => !excluidas.includes(f.id)).length

  const toggle = (id) => {
    setExcluidas((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const confirmar = async () => {
    if (accion === 'devolver' && !motivo.trim()) {
      setError('El motivo es obligatorio')
      return
    }
    setEnviando(true)
    setError('')
    try {
      await api.post(`/lotes/${loteId}/revisar-gestor`, {
        accion,
        excluir_solicitud_ids: accion === 'aprobar' ? excluidas : [],
        motivo: motivo.trim() || undefined,
      })
      onSuccess?.()
      onClose()
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo revisar el lote'))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <ModalOverlay onClose={onClose} isSubmitting={enviando} labelledBy="revisar-lote-titulo">
      {({ requestClose }) => (
        <div className="modal-panel bg-white border border-[#E5E7EB] w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden rounded-md" data-testid="revisar-lote-modal" data-paso={paso}>
          <div className="bg-[#0F172A] border-b-2 border-[#1A6B3A] px-4 py-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#86EFAC]">Revisar lote masivo</p>
            <h2 id="revisar-lote-titulo" className="text-white font-bold text-lg mt-1">{lote?.empresa || 'Lote'} · {lote?.codigo}</h2>
            <p className="text-slate-300 text-xs mt-0.5">{lote?.tipo_servicio} · {lote?.patron_recurrencia || `${lote?.total_fechas || 0} fechas`}</p>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3">
            <p className="text-sm text-[#334155]">
              Horario base {formatHora(lote?.hora_inicio_base)} – {formatHora(lote?.hora_fin_base)} · {lote?.municipio}
            </p>
            {grupos.map((grupo) => (
              <section key={grupo.clave} className="rounded-md border border-[#E5E7EB]">
                <p className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-[#64748B] bg-[#F8FAFC]">
                  {etiquetaMes(grupo.clave)} ({grupo.items.length})
                </p>
                {grupo.items.map((fecha) => (
                  <label key={fecha.id} className="flex items-center gap-2 px-3 py-2 border-t border-[#F1F5F9] text-sm">
                    <input
                      type="checkbox"
                      checked={!excluidas.includes(fecha.id)}
                      onChange={() => toggle(fecha.id)}
                      data-testid={`revisar-lote-fecha-${fecha.id}`}
                    />
                    <span>{formatFechaLarga(fecha.fecha)} · {formatHora(fecha.hora_inicio)}</span>
                  </label>
                ))}
              </section>
            ))}
            {error && <p className="text-sm text-[#B91C1C]" role="alert">{error}</p>}
          </div>
          {paso === 1 ? (
            <div className="border-t border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
              <button type="button" onClick={requestClose} className={BTN_CANCEL}>Cancelar</button>
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <button
                  type="button"
                  className="rounded-md border border-[#FECACA] px-3 py-2 text-sm font-semibold text-[#B91C1C]"
                  onClick={() => { setAccion('devolver'); setPaso(2); setError('') }}
                >
                  Devolver lote a Por corregir
                </button>
                <button
                  type="button"
                  data-testid="revisar-lote-aprobar"
                  className="rounded-md bg-[#1A6B3A] px-3 py-2 text-sm font-semibold text-white"
                  onClick={() => { setAccion('aprobar'); setPaso(2); setError('') }}
                >
                  Aprobar {aAprobar} fecha{aAprobar === 1 ? '' : 's'}
                </button>
              </div>
            </div>
          ) : (
            <div className="border-t border-[#86EFAC] bg-[#ECFDF5] px-4 py-3 space-y-3" data-testid="revisar-lote-paso2">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-5 h-5 text-[#1A6B3A] mt-0.5" />
                <p className="text-sm font-semibold text-[#14532D]">
                  {accion === 'aprobar'
                    ? `¿Confirmas aprobar ${aAprobar} fecha${aAprobar === 1 ? '' : 's'} y enviarlas a Recreación?`
                    : '¿Confirmas devolver el lote a Por corregir?'}
                </p>
              </div>
              {accion === 'devolver' && (
                <textarea
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  rows={2}
                  placeholder="Motivo obligatorio"
                  className="field-input resize-none"
                  data-testid="revisar-lote-motivo"
                />
              )}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
                <button type="button" onClick={requestClose} className={BTN_CANCEL}>Cancelar</button>
                <div className="flex justify-end gap-2">
                <button type="button" className="text-sm font-semibold" onClick={() => setPaso(1)}>Volver</button>
                <button
                  type="button"
                  data-testid="revisar-lote-confirmar"
                  disabled={enviando}
                  onClick={confirmar}
                  className="rounded-md bg-[#1A6B3A] px-3 py-2 text-sm font-semibold text-white"
                >
                  {accion === 'aprobar' ? `Sí, aprobar ${aAprobar} fechas` : 'Sí, devolver lote'}
                </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </ModalOverlay>
  )
}
