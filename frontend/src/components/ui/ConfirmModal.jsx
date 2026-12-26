import useModalDismiss from './useModalDismiss'

export default function ConfirmModal({
  title = 'Confirmar acción',
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  tone = 'danger',
  loading = false,
  stacked = false,
  onConfirm,
  onClose,
}) {
  const confirmCls = tone === 'danger' ? 'btn-danger' : 'btn-primary'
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
      <div className="modal-confirm relative bg-white rounded-md border border-[#E5E7EB] w-full max-w-md max-h-[90dvh] overflow-hidden flex flex-col">
        <div className="bg-[#111827] border-b-2 border-[#1A6B3A] px-5 py-4 shrink-0">
          <h2 id="confirm-modal-title" className="text-white font-bold">{title}</h2>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-5 space-y-4">
          <p className="text-sm text-[#111827] leading-relaxed">{message}</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={requestClose} disabled={loading} className="btn-secondary">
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
