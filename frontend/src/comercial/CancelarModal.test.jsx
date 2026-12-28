import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import CancelarModal from './CancelarModal'
import { BTN_CANCEL } from '../components/ui/btnCancel'

vi.mock('../services/api', () => ({
  default: {
    post: vi.fn(),
  },
}))

vi.mock('../utils/notify', () => ({
  notify: {
    error: vi.fn(),
    success: vi.fn(),
    apiError: vi.fn(),
  },
}))

const solicitud = {
  id: 18,
  empresa: 'Alpina S.A.',
  estado: 'programado',
  tipo_servicio: 'Pausa Activa',
  fecha_evento: '2026-12-30',
  hora_inicio: '09:00',
  hora_fin: '11:00',
  recreadores_asignados: [],
}

describe('CancelarModal', () => {
  it('pinta Cancelar en rojo sólido junto a la acción principal verde', () => {
    render(<CancelarModal solicitud={solicitud} onClose={vi.fn()} onSuccess={vi.fn()} />)

    const cancelar = screen.getByRole('button', { name: 'Cancelar' })
    expect(cancelar.className).toContain('bg-[#DC2626]')
    expect(cancelar.className).toContain('text-white')
    expect(cancelar.className).not.toContain('bg-white')
    expect(cancelar.className).toContain(BTN_CANCEL)

    const enviar = screen.getByRole('button', { name: 'Solicitar cancelación' })
    expect(enviar.className).toContain('btn-primary')
  })
})
