import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import SolicitudDetailModal from './SolicitudDetailModal'

const solicitud = {
  id: 22,
  empresa: 'Coomeva',
  estado: 'programado',
  tipo_servicio: 'Rumba Dorada',
  fecha_evento: '2026-12-30',
  hora_inicio: '09:00',
  hora_fin: '11:00',
  ciudad: 'Ibagué',
  direccion: 'Cra 5 #10-20',
  cantidad_recreadores: 2,
  cantidad_personas: 40,
  tipo_publico: 'Adultos',
  contacto: 'Ana Pérez',
  telefono_email: '3001234567',
  user_full_name: 'Laura Gómez',
  user_username: 'promotor1',
}

describe('SolicitudDetailModal', () => {
  it('muestra Reprogramar y Solicitar cancelación y cierra el detalle al pulsarlos', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const onReprogramar = vi.fn()
    const onSolicitarCancelacion = vi.fn()

    render(
      <SolicitudDetailModal
        solicitud={solicitud}
        onClose={onClose}
        onReprogramar={onReprogramar}
        onSolicitarCancelacion={onSolicitarCancelacion}
      />,
    )

    expect(screen.getByRole('button', { name: 'Reprogramar' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Solicitar cancelación' })).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Reprogramar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onReprogramar).toHaveBeenCalledWith(solicitud)

    onClose.mockClear()
    await user.click(screen.getByRole('button', { name: 'Solicitar cancelación' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onSolicitarCancelacion).toHaveBeenCalledWith(solicitud)
  })

  it('oculta las acciones cuando el caller no pasa callbacks', () => {
    render(<SolicitudDetailModal solicitud={solicitud} onClose={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Reprogramar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Solicitar cancelación' })).toBeNull()
  })
})
