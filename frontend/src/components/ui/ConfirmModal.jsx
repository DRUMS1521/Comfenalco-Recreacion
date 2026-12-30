import { AlertTriangle } from 'lucide-react'
import useModalDismiss from './useModalDismiss'
import { BTN_CANCEL, BTN_KEEP, esEtiquetaCancelar } from './btnCancel'

export default function ConfirmModal({
  title = 'Confirmar acción',
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  tone = 'danger',
  warning = false,
  loading = false,
  stacked = false,
  onConfirm,
  onClose,
}) {
  const esAdvertencia = warning || tone === 'danger' || esEtiquetaCancelar(confirmLabel)
  const cancelEsSeguro = String(cancelLabel || '').trim().toLowerCase() === 'seguir editando'
  const cancelCls = cancelEsSeguro
    ? BTN_KEEP
    : (esEtiquetaCancelar(cancelLabel) ? BTN_CANCEL : 'btn-secondary')
  const confirmCls = esEtiquetaCancelar(confirmLabel)
    ? BTN_CANCEL
    : (tone === 'danger' ? 'btn-danger-solid' : 'btn-primary')
  const { requestClose, overlayProps } = useModalDismiss({
    onClose,
    isDirty: false,
    isSubmitting: loading,
  })

  return (
    <div
      className={`modal-overlay${stacked ? ' modal-overlay-top' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      data-modal-overlay=""
      {...overlayProps}
    >
      <div className="modal-confirm relative bg-white rounded-md border border-[#E5E7EB] w-full max-w-md max-h-[90dvh] overflow-hidden flex flex-col" data-testid="confirm-modal">
        <div
          className={`bg-[#0F172A] border-b-2 px-5 py-4 shrink-0 ${esAdvertencia ? 'border-[#F59E0B]' : 'border-[#1A6B3A]'}`}
          data-testid="confirm-modal-header"
        >
          <h2 id="confirm-modal-title" className="text-white font-bold flex items-center gap-2">
            {esAdvertencia && (
              <AlertTriangle className="w-5 h-5 text-[#F59E0B] shrink-0" aria-hidden="true" data-testid="confirm-modal-warning-icon" />
            )}
            {title}
          </h2>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-5 py-4">
          <p className="text-sm text-[#111827] leading-relaxed">{message}</p>
        </div>
        <div className="shrink-0 bg-[#F8FAFC] border-t border-[#E5E7EB] px-5 py-3">
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <button type="button" onClick={requestClose} disabled={loading} className={cancelCls}>
              {cancelLabel}
            </button>
            <button type="button" onClick={onConfirm} disabled={loading} className={confirmCls}>
              {loading ? 'Procesando…' : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
