import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CotizacionesHub from './CotizacionesHub'

const historialDemo = {
  items: [
    {
      clave: 'turismo-1',
      origen: 'turismo',
      origen_id: 1,
      tipo: 'turismo',
      consecutivo: 'CTU-2026-0001',
      titulo: 'Plan promocional Tolú-Coveñas',
      cliente: 'Celsia Tolima',
      fecha: '2026-12-20T15:00:00+00:00',
      personas: 20,
      buses: 1,
      estado: 'generada',
      estado_label: 'PDF listo',
      total: 10800000,
      destino_slug: 'tolu-covenas',
      foto: '/turismo/tolu-covenas.jpg',
    },
    {
      clave: 'evento-9',
      origen: 'evento',
      origen_id: 9,
      tipo: 'evento',
      consecutivo: '113102001-R-1062',
      titulo: 'Día de la Familia',
      cliente: 'Alpina S.A.',
      fecha: '2026-12-18T15:00:00+00:00',
      personas: 80,
      buses: null,
      estado: 'en_vobo',
      estado_label: 'En VoBo',
      total: null,
    },
  ],
  conteos: { todas: 2, turismo: 1, eventos: 1 },
  metricas: { cotizaciones_mes: 2, planes_turisticos: 1, monto_cotizado: 10800000 },
  destinos_activos: 19,
}

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(() => Promise.resolve({ data: historialDemo })),
    post: vi.fn(),
  },
}))

vi.mock('./CotizacionesView', () => ({
  default: ({ cotizacionInicialId }) => (
    <div>Vista de eventos{cotizacionInicialId ? ` #${cotizacionInicialId}` : ''}</div>
  ),
}))

vi.mock('./CotizadorTurismoView', () => ({
  default: ({ onVolver }) => (
    <div>
      <button type="button" onClick={onVolver}>volver</button>
      Cotizador turístico
    </div>
  ),
}))

describe('CotizacionesHub', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('muestra cabecera, métricas, tarjetas editoriales e historial', async () => {
    render(<CotizacionesHub />)
    expect(screen.getByText('Centro de Cotizaciones')).toBeTruthy()
    expect(screen.getByTestId('cotizar-eventos')).toHaveTextContent('Cotizar Eventos y Servicios')
    expect(screen.getByTestId('cotizar-plan-turistico')).toHaveTextContent('Cotizar Plan Turístico')
    await waitFor(() => {
      expect(screen.getByTestId('hub-metricas')).toHaveTextContent('2')
    })
    expect(screen.getByText('Turismo Comfenalco · 19 destinos')).toBeTruthy()
    expect(screen.getAllByText(/CTU-2026-0001/).length).toBeGreaterThan(0)
    expect(screen.getByText('Historial de lo cotizado')).toBeTruthy()
  })

  it('abre el flujo de eventos sin alterar su vista', async () => {
    const user = userEvent.setup()
    render(<CotizacionesHub />)
    await user.click(screen.getByTestId('cta-cotizar-evento'))
    expect(screen.getByText('Vista de eventos')).toBeTruthy()
  })

  it('oculta el selector grande al entrar al cotizador turístico', async () => {
    const user = userEvent.setup()
    render(<CotizacionesHub />)
    await user.click(screen.getByTestId('cta-cotizar-turismo'))
    expect(screen.getByText('Cotizador turístico')).toBeTruthy()
    expect(screen.queryByTestId('selector-cotizaciones')).toBeNull()
  })

  it('filtra el historial y abre un evento desde la tabla', async () => {
    const user = userEvent.setup()
    render(<CotizacionesHub />)
    await waitFor(() => expect(screen.getAllByText(/CTU-2026-0001/).length).toBeGreaterThan(0))
    await user.click(screen.getByTestId('tab-eventos'))
    expect(screen.queryByText(/CTU-2026-0001/)).toBeNull()
    expect(screen.getAllByText(/113102001-R-1062/).length).toBeGreaterThan(0)
    await user.click(screen.getAllByRole('button', { name: 'Abrir' })[0])
    expect(screen.getByText('Vista de eventos #9')).toBeTruthy()
  })
})
