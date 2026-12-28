import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import CancelarModal from './CancelarModal'
import { BTN_CANCEL } from '../components/ui/btnCancel'
import api from '../services/api'

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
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

const solicitudProgramada = {
  id: 18,
  empresa: 'Alpina S.A.',
  estado: 'programado',
  tipo_servicio: 'Pausa Activa',
  fecha_evento: '2026-12-30',
  hora_inicio: '09:00',
  hora_fin: '11:00',
  recreadores_asignados: [],
}

const solicitudPendiente = {
  ...solicitudProgramada,
  id: 19,
  estado: 'pendiente',
}

describe('CancelarModal', () => {
  beforeEach(() => {
    api.get.mockReset()
    api.post.mockReset()
    api.get.mockResolvedValue({
      data: {
        permitido: true,
        mensaje: 'Dentro de la ventana de cancelación.',
        regla: 'Solo se puede solicitar la cancelación de una actividad programada en jornada laboral de Comfenalco Tolima.',
      },
    })
  })

  it('pinta Cancelar y Solicitar cancelación en rojo sólido', async () => {
    render(<CancelarModal solicitud={solicitudProgramada} onClose={vi.fn()} onSuccess={vi.fn()} />)

    const cancelar = screen.getByRole('button', { name: 'Cancelar' })
    expect(cancelar.className).toContain('bg-[#DC2626]')
    expect(cancelar.className).toContain('text-white')
    expect(cancelar.className).not.toContain('bg-white')
    expect(cancelar.className).toContain(BTN_CANCEL)

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/comercial/reprogramacion/ventana', {
        params: { fecha_evento: '2026-12-30', accion: 'cancelar' },
      })
    })

    const enviar = screen.getByRole('button', { name: 'Solicitar cancelación' })
    expect(enviar.className).toContain('bg-[#DC2626]')
    expect(enviar.className).toContain('text-white')
    expect(enviar.className).toContain('hover:bg-[#B91C1C]')
    expect(enviar.className).not.toContain('bg-white')
    expect(enviar.className).not.toContain('btn-primary')
  })

  it('bloquea el envío de una programada fuera de la ventana laboral', async () => {
    api.get.mockResolvedValue({
      data: {
        permitido: false,
        detalle: 'fuera de jornada',
        mensaje: 'Solo se puede solicitar la cancelación de una actividad programada en jornada laboral de Comfenalco Tolima.',
        regla: 'Solo se puede solicitar la cancelación de una actividad programada en jornada laboral de Comfenalco Tolima: lunes a viernes, de 7:00 a. m. a 12:00 m. y de 2:00 p. m. a 5:00 p. m.',
      },
    })

    render(<CancelarModal solicitud={solicitudProgramada} onClose={vi.fn()} onSuccess={vi.fn()} />)

    expect(await screen.findByText('Fuera de la ventana de cancelación')).toBeTruthy()
    expect(screen.getByText('fuera de jornada')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Solicitar cancelación' })).toBeDisabled()
  })

  it('no consulta la ventana laboral si la solicitud está pendiente', async () => {
    render(<CancelarModal solicitud={solicitudPendiente} onClose={vi.fn()} onSuccess={vi.fn()} />)

    expect(screen.queryByText('Dentro de la jornada laboral')).toBeNull()
    expect(api.get).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Solicitar cancelación' })).not.toBeDisabled()
  })
})
