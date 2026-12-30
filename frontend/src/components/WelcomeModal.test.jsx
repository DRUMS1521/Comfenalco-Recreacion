import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import WelcomeModal from './WelcomeModal'

const recreador = {
  full_name: 'Andres Garcia',
  username: 'andres.garcia',
  cargo: 'Recreador',
  is_recreador: true,
}

const admin = {
  full_name: 'Jennifer Lopez',
  username: 'jennifer',
  cargo: 'Secretaria de Recreación',
  is_admin: true,
}

function renderModal(props = {}) {
  const onClose = vi.fn()
  const onNavigate = vi.fn()
  const utils = render(
    <WelcomeModal
      user={recreador}
      solicitudes={[]}
      onClose={onClose}
      onNavigate={onNavigate}
      {...props}
    />,
  )
  return { onClose, onNavigate, ...utils }
}

describe('WelcomeModal', () => {
  it('muestra solo la tarjeta compacta cuando todos los contadores están en 0', async () => {
    const user = userEvent.setup()
    const { onClose, onNavigate } = renderModal()

    expect(screen.getByTestId('welcome-modal')).toHaveAttribute('data-compact', 'true')
    expect(screen.queryByText('Tu resumen de hoy')).not.toBeInTheDocument()
    expect(screen.queryByText('Programadas activas')).not.toBeInTheDocument()
    expect(screen.getByText('Todo al día hoy')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continuar al panel →' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Continuar al panel →' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onNavigate).not.toHaveBeenCalled()
  })

  it('cierra el modal compacto con la × y con Escape', async () => {
    const user = userEvent.setup()
    const { onClose } = renderModal()

    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(onClose).toHaveBeenCalledTimes(1)

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('cierra el modal compacto al hacer clic afuera', () => {
    const { onClose } = renderModal()

    const overlay = document.querySelector('[data-modal-overlay]')
    fireEvent.mouseDown(overlay)
    fireEvent.click(overlay)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('mantiene el modal de dos columnas cuando al menos un contador es mayor que 0', () => {
    renderModal({
      user: admin,
      resumen: { por_estado: { pendiente: 2, 'por corregir': 0, programado: 0 } },
    })

    expect(screen.getByTestId('welcome-modal')).toHaveAttribute('data-compact', 'false')
    expect(screen.getByText('Tu resumen de hoy')).toBeInTheDocument()
    expect(screen.getByText('Programadas activas')).toBeInTheDocument()
    expect(screen.getByText('2 Pendientes de revisar')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continuar al panel →' })).toBeInTheDocument()
  })

  it('mantiene las dos columnas si solo hay programadas activas', () => {
    renderModal({
      solicitudes: [{
        id: 28,
        estado: 'programado',
        fecha_evento: '2027-01-04',
        hora_inicio: '10:00',
        hora_fin: '12:00',
      }],
    })

    expect(screen.getByTestId('welcome-modal')).toHaveAttribute('data-compact', 'false')
    expect(screen.getByText('Tu resumen de hoy')).toBeInTheDocument()
    expect(screen.getByText('Programadas activas')).toBeInTheDocument()
  })
})
