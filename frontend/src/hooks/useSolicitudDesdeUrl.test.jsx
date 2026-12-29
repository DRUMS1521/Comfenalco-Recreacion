import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import useSolicitudDesdeUrl from './useSolicitudDesdeUrl'

const navegar = vi.fn()
const apiGet = vi.fn()
const notifyError = vi.fn()
const notifyApiError = vi.fn()

vi.mock('../services/api', () => ({
  default: { get: (...args) => apiGet(...args) },
}))

vi.mock('../contexts/VistaPanelContext', () => ({
  useVistaPanel: () => ({
    estado: { solicitud: '123', vista: 'lista' },
    navegar,
  }),
}))

vi.mock('../contexts/NotificacionesContext', () => ({
  default: () => ({ aperturaDestino: 1 }),
}))

vi.mock('../utils/notify', () => ({
  notify: {
    error: (...args) => notifyError(...args),
    apiError: (...args) => notifyApiError(...args),
  },
}))

function Probe() {
  const { solicitud, solicitudId } = useSolicitudDesdeUrl()
  return (
    <div>
      <span data-testid="sid">{solicitudId}</span>
      <span data-testid="empresa">{solicitud?.empresa || ''}</span>
    </div>
  )
}

describe('useSolicitudDesdeUrl', () => {
  beforeEach(() => {
    navegar.mockReset()
    apiGet.mockReset()
    notifyError.mockReset()
    notifyApiError.mockReset()
  })

  it('consulta GET /solicitudes/{id} aunque la lista no la tenga', async () => {
    apiGet.mockResolvedValue({ data: { id: 123, empresa: 'Sin Universal Sas' } })
    render(<Probe />)
    await waitFor(() => {
      expect(screen.getByTestId('empresa')).toHaveTextContent('Sin Universal Sas')
    })
    expect(apiGet).toHaveBeenCalledWith('/solicitudes/123')
  })

  it('si no hay permiso muestra un aviso y limpia ?solicitud=', async () => {
    apiGet.mockRejectedValue({ response: { status: 403 } })
    render(<Probe />)
    await waitFor(() => {
      expect(notifyError).toHaveBeenCalledWith('No tienes permiso para ver la solicitud #123.')
    })
    expect(navegar).toHaveBeenCalledWith({ solicitud: '' }, { replace: true })
  })
})
