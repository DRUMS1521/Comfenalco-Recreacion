import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../services/api'
import RevisarLoteModal from './RevisarLoteModal'

vi.mock('../services/api', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}))

const lote = {
  id: 4,
  codigo: 'LOTE-2026-0002',
  empresa: 'Alpina S.A.',
  tipo_servicio: 'Rumba Kids',
  municipio: 'Ibagué',
  hora_inicio_base: '09:00',
  hora_fin_base: '10:00',
  total_fechas: 2,
  patron_recurrencia: 'Semanal · Miércoles · 2 fechas',
  fechas: [
    { id: 11, fecha: '2027-01-06', hora_inicio: '09:00', hora_fin: '10:00', estado: 'en validacion comercial' },
    { id: 12, fecha: '2027-01-13', hora_inicio: '09:00', hora_fin: '10:00', estado: 'en validacion comercial' },
  ],
}

describe('RevisarLoteModal', () => {
  beforeEach(() => {
    window.matchMedia = vi.fn((query) => ({
      matches: query.includes('prefers-reduced-motion') || query.includes('pointer: coarse'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
    api.get.mockResolvedValue({ data: lote })
    api.post.mockResolvedValue({ data: lote })
  })

  it('exige confirmación explícita antes de aprobar', async () => {
    const user = userEvent.setup()
    render(<RevisarLoteModal loteId={4} onClose={vi.fn()} onSuccess={vi.fn()} />)
    expect(await screen.findByTestId('revisar-lote-modal')).toBeInTheDocument()
    await user.click(screen.getByTestId('revisar-lote-aprobar'))
    expect(screen.getByTestId('revisar-lote-paso2')).toHaveTextContent('Sí, aprobar 2 fechas')
    expect(screen.getByRole('button', { name: 'Cancelar' }).className).toMatch(/btn-cancel|DC2626/)
    await user.click(screen.getByTestId('revisar-lote-confirmar'))
    expect(api.post).toHaveBeenCalledWith('/lotes/4/revisar-gestor', expect.objectContaining({ accion: 'aprobar' }))
  })
})
