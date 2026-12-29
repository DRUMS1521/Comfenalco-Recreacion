import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import SolicitudModal from './SolicitudModal'
import { BTN_CANCEL, BTN_KEEP } from './ui/btnCancel'

vi.mock('../hooks/useAuth', () => ({
  default: () => ({
    user: { is_admin: true, is_promotor: false, cargo: 'Jefe de Recreación' },
  }),
}))

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(() => Promise.resolve({ data: [] })),
    post: vi.fn(),
  },
}))

vi.mock('./MapPickerLazy', () => ({
  default: () => null,
}))

vi.mock('../utils/notify', () => ({
  notify: {
    error: vi.fn(),
    success: vi.fn(),
    apiError: vi.fn(),
  },
}))

describe('SolicitudModal — Cancelar', () => {
  it('pinta Cancelar en rojo sólido', () => {
    render(<SolicitudModal onClose={vi.fn()} onSuccess={vi.fn()} />)

    const cancelar = screen.getByRole('button', { name: 'Cancelar' })
    expect(cancelar.className).toContain('bg-[#DC2626]')
    expect(cancelar.className).toContain('text-white')
    expect(cancelar.className).not.toContain('bg-white')
    expect(cancelar.className).toBe(BTN_CANCEL)

    const siguiente = screen.getByRole('button', { name: 'Siguiente →' })
    expect(siguiente.className).toContain('btn-primary')
  })

  it('abre el diálogo de descarte con Sí, cancelar en rojo y Seguir editando en verde', async () => {
    const user = userEvent.setup()
    render(<SolicitudModal onClose={vi.fn()} onSuccess={vi.fn()} />)

    await user.click(screen.getByTestId('tipo-cliente-afiliado'))
    await user.type(screen.getByPlaceholderText('Número de cédula'), '123456')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.getByText('Tienes cambios sin guardar. Si sales ahora se perderán.')).toBeTruthy()

    const siCancelar = screen.getByRole('button', { name: 'Sí, cancelar' })
    expect(siCancelar.className).toContain('bg-[#DC2626]')
    expect(siCancelar.className).toContain('text-white')
    expect(siCancelar.className).not.toContain('bg-white')

    const seguir = screen.getByRole('button', { name: 'Seguir editando' })
    expect(seguir.className).toBe(BTN_KEEP)
    expect(seguir.className).toContain('bg-[#1A6B3A]')
    expect(seguir.className).toContain('text-white')
  })
})
