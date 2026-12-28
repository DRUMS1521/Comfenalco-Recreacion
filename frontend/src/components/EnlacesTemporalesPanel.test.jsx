import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import EnlacesTemporalesPanel from './EnlacesTemporalesPanel'
import api from '../services/api'

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

vi.mock('../utils/notify', () => ({
  notify: {
    success: vi.fn(),
    error: vi.fn(),
    apiError: vi.fn(),
  },
}))

const ENLACE = {
  id: 7,
  etiqueta: 'Talento Humano',
  creado_por_nombre: 'Jennifer',
  expires_at: '2026-12-30T18:00:00+00:00',
  solicitudes_count: 2,
  estado: 'Activo',
  token: 'token-opaco-de-prueba',
}

describe('EnlacesTemporalesPanel', () => {
  beforeEach(() => {
    api.get.mockReset()
    api.post.mockReset()
    api.get.mockResolvedValue({ data: [ENLACE] })
    api.post.mockResolvedValue({ data: ENLACE })
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    })
  })

  it('lista enlaces y permite generar uno con preset', async () => {
    const user = userEvent.setup()
    render(<EnlacesTemporalesPanel onClose={() => {}} />)

    expect(await screen.findByTestId('enlaces-temporales-panel')).toBeTruthy()
    expect((await screen.findAllByText('Talento Humano')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Jennifer').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Activo').length).toBeGreaterThan(0)
    expect(screen.getAllByText('2').length).toBeGreaterThan(0)

    await user.click(screen.getByTestId('preset-2h'))
    await user.type(screen.getByTestId('enlace-etiqueta'), 'Bienestar')
    await user.click(screen.getByTestId('btn-generar-enlace'))

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/enlaces-publicos/', {
        etiqueta: 'Bienestar',
        preset: '2h',
      })
    })
  })

  it('pide confirmación en rojo antes de revocar', async () => {
    const user = userEvent.setup()
    render(<EnlacesTemporalesPanel onClose={() => {}} />)
    const revocar = await screen.findAllByRole('button', { name: 'Revocar' })
    await user.click(revocar[0])
    expect(screen.getByTestId('revocar-enlace-modal')).toBeTruthy()
    const confirmar = screen.getByTestId('btn-confirmar-revocar')
    expect(confirmar.className).toContain('bg-[#DC2626]')
    await user.click(confirmar)
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/enlaces-publicos/7/revocar')
    })
  })
})
