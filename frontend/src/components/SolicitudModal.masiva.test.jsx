import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../services/api'
import SolicitudModal from './SolicitudModal'

const authState = { user: { username: 'jennifer', cargo: 'Secretaria de Recreación', is_admin: true } }

const empresaHotel = {
  id: 11,
  nombre: 'Hotel Estelar Altamira',
  nit: '830.045.678-9',
  municipio: 'Ibagué',
  direccion: 'Cra 5 # 12-40',
  persona_contacto: 'María López',
  celular: '3001234567',
  sucursales: [{
    id: 21,
    activa: true,
    municipio: 'Espinal',
    direccion: 'Calle 60 # 8-15',
    persona_contacto: 'Carlos Ruiz',
    celular: '3109876543',
  }],
  sucursales_activas_count: 1,
}

vi.mock('../services/api', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}))
vi.mock('../hooks/useAuth', () => ({ default: () => authState }))
vi.mock('./MapPickerLazy', () => ({ default: () => <div data-testid="mapa-mock" /> }))
vi.mock('../utils/notify', () => ({ notify: { error: vi.fn(), success: vi.fn(), apiError: vi.fn() } }))

function mockMatchMedia() {
  window.matchMedia = vi.fn((query) => ({
    matches: query.includes('prefers-reduced-motion') || query.includes('pointer: coarse'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

describe('SolicitudModal — varias fechas', () => {
  beforeEach(() => {
    mockMatchMedia()
    api.get.mockResolvedValue({ data: [empresaHotel] })
    api.post.mockResolvedValue({ data: { id: 1 } })
  })

  async function irAPaso3(user) {
    const input = screen.getByPlaceholderText(/Buscar empresa/)
    await user.click(input)
    await user.click(await screen.findByRole('button', { name: /Hotel Estelar Altamira/ }))
    await user.click(screen.getByRole('button', { name: 'Siguiente →' }))
    await user.type(screen.getByPlaceholderText('Ej: 2'), '2')
    await user.type(screen.getByPlaceholderText('Ej: 50'), '40')
    await user.selectOptions(document.querySelector('select[name="tipo_publico"]'), 'Adultos')
    await user.selectOptions(document.querySelector('select[name="tipo_servicio"]'), 'Dance Ball Fit')
    await user.click(screen.getByRole('button', { name: 'Siguiente →' }))
  }

  it('mantiene una fecha por defecto y abre el asistente masivo', async () => {
    const user = userEvent.setup()
    render(<SolicitudModal onClose={vi.fn()} onSuccess={vi.fn()} />)
    await irAPaso3(user)
    expect(screen.getByTestId('modo-fechas-una')).toHaveAttribute('aria-checked', 'true')
    expect(document.querySelector('input[name="fecha_evento"]')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Crear solicitud' })).toBeInTheDocument()

    await user.click(screen.getByTestId('modo-fechas-varias'))
    expect(screen.getByTestId('panel-varias-fechas')).toBeInTheDocument()
    expect(screen.getByTestId('masiva-omitir-festivos')).toBeChecked()
    expect(screen.getByTestId('masiva-calendario')).toBeInTheDocument()
    expect(screen.getByTestId('masiva-atajo-1m')).toBeInTheDocument()
    expect(screen.getByTestId('masiva-atajo-anio')).toBeInTheDocument()
    expect(screen.getByTestId('masiva-leyenda')).toHaveTextContent('Verde = seleccionada')
    expect(screen.getByRole('button', { name: /Crear \d+ solicitudes/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar' }).className).toMatch(/DC2626|btn-cancel/)
  })

  it('en varias fechas muestra la tarjeta resumen de empresa y sucursal', async () => {
    const user = userEvent.setup()
    api.get.mockImplementation((url) => {
      if (url === '/empresas/' || String(url).startsWith('/empresas')) {
        return Promise.resolve({
          data: [{
            id: 11,
            nombre: 'Hotel Estelar Altamira',
            nit: '830.045.678-9',
            municipio: 'Ibagué',
            direccion: 'Cra 5 # 12-40',
            persona_contacto: 'María López',
            celular: '3001234567',
            sucursales: [{
              id: 21,
              activa: true,
              municipio: 'Espinal',
              direccion: 'Calle 60 # 8-15',
              persona_contacto: 'Carlos Ruiz',
              celular: '3109876543',
            }],
            sucursales_activas_count: 1,
          }],
        })
      }
      return Promise.resolve({ data: [] })
    })
    render(<SolicitudModal onClose={vi.fn()} onSuccess={vi.fn()} />)
    const input = screen.getByPlaceholderText(/Buscar empresa/)
    await user.click(input)
    await user.click(await screen.findByRole('button', { name: /Hotel Estelar Altamira/ }))
    await user.selectOptions(document.querySelector('select[name="sede"]'), '21')
    const resumen = await screen.findByTestId('datos-empresa-resumen')
    expect(resumen).toHaveTextContent('Espinal')
    expect(resumen).toHaveTextContent('Calle 60 # 8-15')
    expect(resumen).toHaveTextContent('Carlos Ruiz')
    expect(screen.queryByPlaceholderText('Ej: Ibagué')).toBeNull()
    expect(screen.queryByPlaceholderText('Nombre completo')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Siguiente →' }))
    await user.type(screen.getByPlaceholderText('Ej: 2'), '2')
    await user.type(screen.getByPlaceholderText('Ej: 50'), '40')
    await user.selectOptions(document.querySelector('select[name="tipo_publico"]'), 'Adultos')
    await user.selectOptions(document.querySelector('select[name="tipo_servicio"]'), 'Dance Ball Fit')
    await user.click(screen.getByRole('button', { name: 'Siguiente →' }))
    await user.click(screen.getByTestId('modo-fechas-varias'))

    expect(screen.getByTestId('panel-varias-fechas')).toBeInTheDocument()
  })

  it('Afiliado y Particular ocultan varias fechas y vuelven a una sola fecha', async () => {
    const user = userEvent.setup()
    render(<SolicitudModal onClose={vi.fn()} onSuccess={vi.fn()} />)
    await irAPaso3(user)
    await user.click(screen.getByTestId('modo-fechas-varias'))
    expect(screen.getByTestId('panel-varias-fechas')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '← Atrás' }))
    await user.click(screen.getByRole('button', { name: '← Atrás' }))
    await user.click(screen.getByTestId('tipo-cliente-afiliado'))
    await user.type(screen.getByPlaceholderText('Número de cédula'), '123456')
    await user.type(screen.getByPlaceholderText('Nombre y apellidos'), 'Ana Pérez')
    await user.type(screen.getByPlaceholderText('Ej: Ibagué'), 'Ibagué')
    await user.type(screen.getByPlaceholderText('Calle, barrio, instalación...'), 'Cra 5 #10-20')
    await user.type(screen.getByPlaceholderText('Nombre completo'), 'Ana Pérez')
    await user.type(screen.getByPlaceholderText('3XX XXX XXXX o correo'), '3001112233')
    await user.click(screen.getByRole('button', { name: 'Siguiente →' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente →' }))
    expect(screen.queryByTestId('toggle-modo-fechas')).toBeNull()
    expect(screen.queryByTestId('modo-fechas-varias')).toBeNull()
    expect(screen.queryByTestId('panel-varias-fechas')).toBeNull()
    expect(document.querySelector('input[name="fecha_evento"]')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Crear solicitud' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '← Atrás' }))
    await user.click(screen.getByRole('button', { name: '← Atrás' }))
    await user.click(screen.getByTestId('tipo-cliente-empresarial'))
    await user.click(screen.getByPlaceholderText(/Buscar empresa/))
    await user.click(await screen.findByRole('button', { name: /Hotel Estelar Altamira/ }))
    await user.click(screen.getByRole('button', { name: 'Siguiente →' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente →' }))
    expect(screen.getByTestId('toggle-modo-fechas')).toBeInTheDocument()
    expect(screen.getByTestId('modo-fechas-una')).toHaveAttribute('aria-checked', 'true')

    await user.click(screen.getByTestId('modo-fechas-varias'))
    expect(screen.getByTestId('panel-varias-fechas')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '← Atrás' }))
    await user.click(screen.getByRole('button', { name: '← Atrás' }))
    await user.click(screen.getByTestId('tipo-cliente-particular'))
    await user.type(screen.getByPlaceholderText('Número de cédula'), '123456')
    await user.type(screen.getByPlaceholderText('Nombre y apellidos'), 'Ana Pérez')
    await user.type(screen.getByPlaceholderText('Ej: Ibagué'), 'Ibagué')
    await user.type(screen.getByPlaceholderText('Calle, barrio, instalación...'), 'Cra 5 #10-20')
    await user.type(screen.getByPlaceholderText('Nombre completo'), 'Ana Pérez')
    await user.type(screen.getByPlaceholderText('3XX XXX XXXX o correo'), '3001112233')
    await user.click(screen.getByRole('button', { name: 'Siguiente →' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente →' }))
    expect(screen.queryByTestId('toggle-modo-fechas')).toBeNull()
    expect(screen.queryByTestId('panel-varias-fechas')).toBeNull()
    expect(document.querySelector('input[name="fecha_evento"]')).toBeTruthy()
  }, 10000)

  it('genera fechas omitiendo festivos y permite marcar el calendario', async () => {
    const user = userEvent.setup()
    render(<SolicitudModal onClose={vi.fn()} onSuccess={vi.fn()} />)
    await irAPaso3(user)
    await user.click(screen.getByTestId('modo-fechas-varias'))
    fireEvent.change(screen.getByTestId('masiva-desde'), { target: { value: '2027-01-04' } })
    fireEvent.change(screen.getByTestId('masiva-hasta'), { target: { value: '2027-01-25' } })
    await user.click(screen.getByTitle('Lunes'))
    await user.click(screen.getByTestId('masiva-generar'))
    expect(await screen.findByTestId('masiva-festivos-omitidos')).toHaveTextContent('Se omitieron')
    expect(screen.getByTestId('masiva-resumen-vivo')).toHaveTextContent('fecha')
  })
})
