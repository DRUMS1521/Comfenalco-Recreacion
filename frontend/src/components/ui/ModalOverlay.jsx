import ConfirmModal from './ConfirmModal'
import useModalDismiss from './useModalDismiss'

export default function ModalOverlay({
  onClose,
  isDirty = false,
  isSubmitting = false,
  className = '',
  stacked = false,
  labelledBy,
  children,
}) {
  const {
    requestClose,
    overlayProps,
    confirmOpen,
    keepEditing,
    discardAndClose,
  } = useModalDismiss({
    onClose,
    isDirty,
    isSubmitting,
  })

  return (
    <>
      <div
        className={`modal-overlay${stacked ? ' modal-overlay-top' : ''}${className ? ` ${className}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        data-modal-overlay=""
        {...overlayProps}
      >
        {typeof children === 'function' ? children({ requestClose }) : children}
      </div>
      {confirmOpen && (
        <ConfirmModal
          stacked
          warning
          title="¿Estás seguro que deseas cancelar?"
          message="Tienes cambios sin guardar. Si sales ahora se perderán."
          confirmLabel="Sí, cancelar"
          cancelLabel="Seguir editando"
          tone="danger"
          onConfirm={discardAndClose}
          onClose={keepEditing}
        />
      )}
    </>
  )
}
