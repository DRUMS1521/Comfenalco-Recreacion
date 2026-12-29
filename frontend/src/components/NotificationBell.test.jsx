import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import NotificationBell from './NotificationBell'

const abrirDestino = vi.fn()
const setBandejaAbierta = vi.fn()

vi.mock('../contexts/NotificacionesContext', () => ({
  default: () => ({
    items: [{
      id: 9,
      tipo: 'asignacion',
      titulo: 'Solicitud #42 programada',
      mensaje: 'Banco Agrario · recreador asignado',
      solicitud_id: 42,
      url_destino: '/dashboard?vista=inicio&solicitud=42',
      leida: false,
      created_at: '2026-12-28T15:00:00-05:00',
    }],
    unreadCount: 1,
    pestana: 'todas',
    setPestana: () => {},
    cargarBandeja: async () => {},
    marcarTodas: async () => {},
    abrirDestino,
    bandejaAbierta: true,
    setBandejaAbierta,
  }),
}))

describe('NotificationBell', () => {
  it('al hacer clic en una notificación abre el destino de la solicitud', async () => {
    const user = userEvent.setup()
    render(<NotificationBell />)

    await user.click(screen.getByTestId('notif-item-9'))

    expect(abrirDestino).toHaveBeenCalledTimes(1)
    expect(abrirDestino.mock.calls[0][0].solicitud_id).toBe(42)
    expect(abrirDestino.mock.calls[0][0].url_destino).toContain('solicitud=42')
  })

  it('el mousedown de la otra campana no desmonta el ítem antes del clic', async () => {
    abrirDestino.mockClear()
    setBandejaAbierta.mockClear()
    const user = userEvent.setup()
    render(
      <>
        <NotificationBell variant="desktop" />
        <NotificationBell variant="mobile" />
      </>,
    )

    await user.click(screen.getAllByTestId('notif-item-9')[0])

    expect(setBandejaAbierta).not.toHaveBeenCalledWith(false)
    expect(abrirDestino).toHaveBeenCalledTimes(1)
    expect(abrirDestino.mock.calls[0][0].solicitud_id).toBe(42)
  })
})
