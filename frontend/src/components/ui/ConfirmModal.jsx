export default function ConfirmModal({
  title = 'Confirmar acción',
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  tone = 'danger',
  loading = false,
  onConfirm,
  onClose,
}) {
  const confirmCls = tone === 'danger' ? 'btn-danger' : 'btn-primary'
  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="confirm-modal-title">
      <div className="absolute inset-0" onClick={loading ? undefined : onClose} />
      <div className="relative bg-white rounded-md border border-ink-200 w-full max-w-md overflow-hidden">
        <div className="bg-ink-900 border-b-2 border-accent-500 px-5 py-4">
          <h2 id="confirm-modal-title" className="text-white font-bold">{title}</h2>
        </div>
        <div className="p-5 space-y-4">
          <p className="text-sm text-ink-600 leading-relaxed">{message}</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} disabled={loading} className="btn-secondary">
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
