import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../services/api'
import CotizacionesHub from './CotizacionesHub'

const historialDemo = {
  items: [
    {
      id: 1,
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
      tipo_compra_nombre: 'Medio bus',
      destino_duracion: 'Pasadía',
      correo_destino: 'compras@celsia.com',
      creado_por_nombre: 'Laura Gómez',
    },
    {
      id: 9,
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
      ciudad: 'Ibagué',
      lugar: 'Sede Alpina',
      fecha_tentativa: '2026-12-28',
      promotor_nombre: 'Laura Gómez',
      linea_evento: 'eventos',
    },
    {
      id: 10,
      clave: 'evento-10',
      origen: 'evento',
      origen_id: 10,
      tipo: 'evento',
      consecutivo: '113102016-R-1058',
      titulo: 'Integración de fin de año',
      cliente: 'Banco Agrario',
      fecha: '2026-12-16T15:00:00+00:00',
      personas: 40,
      buses: null,
      estado: 'por_cotizar',
      estado_label: 'Por cotizar',
      total: 0,
      ciudad: 'Ibagué',
      linea_evento: 'eventos',
    },
  ],
  conteos: { todas: 3, turismo: 1, eventos: 2 },
  metricas: { cotizaciones_mes: 3, planes_turisticos: 1, monto_cotizado: 10800000 },
  destinos_activos: 19,
}

vi.mock('../hooks/useAuth', () => ({
  default: () => ({ user: { full_name: 'Laura Gómez', username: 'promotor1' } }),
}))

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
  default: ({ onVolver, cotizacionInicialId }) => (
    <div>
      <button type="button" onClick={onVolver}>volver</button>
      Cotizador turístico{cotizacionInicialId ? ` #${cotizacionInicialId}` : ''}
    </div>
  ),
}))

describe('CotizacionesHub', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.get.mockImplementation((url) => {
      if (String(url).includes('/pdf')) {
        return Promise.resolve({ data: new Blob(['pdf']) })
      }
      return Promise.resolve({ data: historialDemo })
    })
    window.open = vi.fn()
  })

  it('muestra cabecera, métricas, tarjetas editoriales e historial', async () => {
    render(<CotizacionesHub />)
    expect(screen.getByText('Centro de Cotizaciones')).toBeTruthy()
    expect(screen.getByTestId('cotizar-eventos')).toHaveTextContent('Cotizar Eventos y Servicios')
    expect(screen.getByTestId('cotizar-plan-turistico')).toHaveTextContent('Cotizar Plan Turístico')
    await waitFor(() => {
      expect(screen.getByTestId('hub-metricas')).toHaveTextContent('3')
    })
    expect(screen.getByText('Turismo Comfenalco · 19 destinos')).toBeTruthy()
    expect(screen.getAllByText(/CTU-2026-0001/).length).toBeGreaterThan(0)
    expect(screen.getByText('Historial de lo cotizado')).toBeTruthy()
    expect(screen.getByTestId('historial-fila-turismo-1')).toHaveTextContent('ID #1')
    expect(screen.getByTestId('historial-fila-evento-9')).toHaveTextContent('ID #9')
    expect(screen.getByTestId('historial-tarjeta-evento-10')).toHaveTextContent('ID #10')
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
    expect(screen.queryByTestId('modal-resumen-cotizacion')).toBeNull()
  })

  it('abre el modal compacto al tocar una fila del historial', async () => {
    const user = userEvent.setup()
    render(<CotizacionesHub />)
    await waitFor(() => expect(screen.getByTestId('historial-fila-evento-9')).toBeTruthy())
    await user.click(screen.getByTestId('historial-fila-evento-9'))
    const modal = screen.getByTestId('modal-resumen-cotizacion')
    expect(modal).toHaveTextContent('Día de la Familia')
    expect(modal).toHaveTextContent('113102001-R-1062')
    expect(modal).toHaveTextContent('Alpina S.A.')
    expect(modal).toHaveTextContent('Por definir')
    expect(modal).toHaveTextContent('80 personas')
    expect(modal).toHaveTextContent('En VoBo')
    expect(modal).toHaveTextContent('Promotor: Laura Gómez')
    expect(modal).toHaveTextContent('ID #9')
  })

  it('cierra el modal con Cerrar, Escape y clic afuera', async () => {
    const user = userEvent.setup()
    render(<CotizacionesHub />)
    await waitFor(() => expect(screen.getByTestId('historial-fila-turismo-1')).toBeTruthy())

    await user.click(screen.getByTestId('historial-fila-turismo-1'))
    expect(screen.getByTestId('modal-resumen-cotizacion')).toHaveTextContent('Plan Turístico')
    expect(screen.getByTestId('modal-resumen-cotizacion')).toHaveTextContent('20 personas · 1 bus')
    await user.click(screen.getByTestId('btn-cerrar-resumen'))
    expect(screen.queryByTestId('modal-resumen-cotizacion')).toBeNull()

    await user.click(screen.getByTestId('historial-fila-turismo-1'))
    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('modal-resumen-cotizacion')).toBeNull()

    await user.click(screen.getByTestId('historial-fila-turismo-1'))
    const overlay = document.querySelector('[data-modal-overlay]')
    fireEvent.mouseDown(overlay)
    fireEvent.click(overlay)
    expect(screen.queryByTestId('modal-resumen-cotizacion')).toBeNull()
  })

  it('no abre el modal al usar Ver PDF, Reenviar o Abrir', async () => {
    const user = userEvent.setup()
    render(<CotizacionesHub />)
    await waitFor(() => expect(screen.getByTestId('historial-fila-turismo-1')).toBeTruthy())

    await user.click(screen.getAllByRole('button', { name: 'Ver PDF' })[0])
    expect(screen.queryByTestId('modal-resumen-cotizacion')).toBeNull()
    expect(api.get).toHaveBeenCalledWith('/cotizaciones-turismo/1/pdf', { responseType: 'blob' })

    await user.click(screen.getAllByRole('button', { name: 'Reenviar' })[0])
    expect(screen.queryByTestId('modal-resumen-cotizacion')).toBeNull()
    expect(screen.getByTestId('modal-reenviar-hub')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))

    await user.click(screen.getAllByRole('button', { name: 'Abrir' })[0])
    expect(screen.queryByTestId('modal-resumen-cotizacion')).toBeNull()
    expect(screen.getByText('Vista de eventos #9')).toBeTruthy()
  })

  it('Ir a la cotización navega al evento o al plan turístico', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<CotizacionesHub />)
    await waitFor(() => expect(screen.getByTestId('historial-fila-evento-9')).toBeTruthy())
    await user.click(screen.getByTestId('historial-fila-evento-9'))
    await user.click(screen.getByTestId('btn-ir-cotizacion'))
    expect(screen.queryByTestId('modal-resumen-cotizacion')).toBeNull()
    expect(screen.getByText('Vista de eventos #9')).toBeTruthy()
    unmount()

    render(<CotizacionesHub />)
    await waitFor(() => expect(screen.getByTestId('historial-fila-turismo-1')).toBeTruthy())
    await user.click(screen.getByTestId('historial-fila-turismo-1'))
    await user.click(screen.getByTestId('btn-ir-cotizacion'))
    expect(screen.getByText('Cotizador turístico #1')).toBeTruthy()
  })

  it('filtra el historial por ID numérico o con numeral', async () => {
    const user = userEvent.setup()
    render(<CotizacionesHub />)
    await waitFor(() => expect(screen.getByTestId('historial-fila-turismo-1')).toBeTruthy())
    await user.type(screen.getByTestId('historial-busqueda'), '#9')
    expect(screen.getByTestId('historial-fila-evento-9')).toBeTruthy()
    expect(screen.queryByTestId('historial-fila-turismo-1')).toBeNull()
    expect(screen.queryByTestId('historial-fila-evento-10')).toBeNull()
    await user.clear(screen.getByTestId('historial-busqueda'))
    await user.type(screen.getByTestId('historial-busqueda'), '9')
    expect(screen.getByTestId('historial-fila-evento-9')).toBeTruthy()
    expect(screen.queryByTestId('historial-fila-turismo-1')).toBeNull()
    await user.clear(screen.getByTestId('historial-busqueda'))
    await user.type(screen.getByTestId('historial-busqueda'), '#10')
    expect(screen.getByTestId('historial-fila-evento-10')).toBeTruthy()
    expect(screen.queryByTestId('historial-fila-evento-9')).toBeNull()
  })

  it('muestra raya cuando el total del evento es 0 o nulo', async () => {
    render(<CotizacionesHub />)
    await waitFor(() => expect(screen.getByTestId('historial-fila-evento-10')).toBeTruthy())
    expect(screen.getByTestId('historial-fila-evento-9')).toHaveTextContent('—')
    expect(screen.getByTestId('historial-fila-evento-10')).toHaveTextContent('—')
    expect(screen.getByTestId('historial-fila-evento-10')).not.toHaveTextContent('$ 0')
    expect(screen.getByTestId('historial-tarjeta-evento-10')).toHaveTextContent('—')
  })
})
