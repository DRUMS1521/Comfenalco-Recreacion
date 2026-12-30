import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import ConfirmModal from './ConfirmModal'
import ModalOverlay from './ModalOverlay'
import { BTN_CANCEL, BTN_KEEP } from './btnCancel'

function clases(el) {
  return el.className
}

describe('ConfirmModal — botones de cancelar y advertencia', () => {
  it('pinta Cancelar en rojo sólido y deja Seguir editando fuera de ese estilo', () => {
    render(
      <ConfirmModal
        title="Confirmar acción"
        message="¿Continuar?"
        confirmLabel="Confirmar"
        cancelLabel="Cancelar"
        tone="primary"
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    )

    const cancelar = screen.getByRole('button', { name: 'Cancelar' })
    expect(clases(cancelar)).toContain('bg-[#DC2626]')
    expect(clases(cancelar)).toContain('text-white')
    expect(clases(cancelar)).not.toContain('bg-white')
    expect(clases(cancelar)).toBe(BTN_CANCEL)
  })

  it('en el descarte de cambios pinta Sí, cancelar en rojo y Seguir editando en verde', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(
      <ModalOverlay onClose={onClose} isDirty>
        {({ requestClose }) => (
          <div>
            <button type="button" onClick={requestClose}>Cerrar formulario</button>
          </div>
        )}
      </ModalOverlay>,
    )

    await user.click(screen.getByRole('button', { name: 'Cerrar formulario' }))

    expect(screen.getByText('¿Estás seguro que deseas cancelar?')).toBeTruthy()
    expect(screen.getByText('Tienes cambios sin guardar. Si sales ahora se perderán.')).toBeTruthy()
    expect(screen.getByTestId('confirm-modal-warning-icon')).toBeTruthy()
    expect(screen.getByTestId('confirm-modal-header').className).toContain('border-[#F59E0B]')

    const siCancelar = screen.getByRole('button', { name: 'Sí, cancelar' })
    expect(clases(siCancelar)).toContain('bg-[#DC2626]')
    expect(clases(siCancelar)).toContain('text-white')
    expect(clases(siCancelar)).not.toContain('bg-white')
    expect(clases(siCancelar)).toBe(BTN_CANCEL)

    const seguir = screen.getByRole('button', { name: 'Seguir editando' })
    expect(clases(seguir)).toContain('bg-[#1A6B3A]')
    expect(clases(seguir)).toContain('text-white')
    expect(clases(seguir)).not.toContain('bg-white')
    expect(clases(seguir)).toBe(BTN_KEEP)
  })

  it('pinta el botón destructivo de confirmación en rojo sólido', () => {
    render(
      <ConfirmModal
        title="Desactivar usuario"
        message="¿Desactivar a Laura Gómez?"
        confirmLabel="Desactivar"
        tone="danger"
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    )

    const desactivar = screen.getByRole('button', { name: 'Desactivar' })
    expect(clases(desactivar)).toContain('btn-danger-solid')
    expect(clases(desactivar)).not.toContain('bg-white')
  })
})
