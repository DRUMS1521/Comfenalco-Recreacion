import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../services/api'
import SolicitudModal from './SolicitudModal'

const authState = { user: null }

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

vi.mock('../hooks/useAuth', () => ({
  default: () => authState,
}))

vi.mock('./MapPickerLazy', () => ({
  default: () => <div data-testid="mapa-mock" />,
}))

vi.mock('../utils/notify', () => ({
  notify: {
    error: vi.fn(),
    success: vi.fn(),
    apiError: vi.fn(),
  },
}))

const empresaConContacto = {
  id: 11,
  nombre: 'Hotel Estelar Altamira',
  nit: '830.045.678-9',
  municipio: 'Ibagué',
  direccion: 'Cra 5 # 12-40',
  persona_contacto: 'María López',
  celular: '3001234567',
  sucursales: [],
  sucursales_activas_count: 0,
}

const empresaSinContacto = {
  ...empresaConContacto,
  id: 12,
  nombre: 'Empresa Sin Contacto',
  persona_contacto: '',
  celular: '',
}

const catalogoPromotor = {
  id: 11,
  nombre: 'Hotel Estelar Altamira',
  tiene_contacto: true,
}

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

function renderModal() {
  return render(<SolicitudModal onClose={vi.fn()} onSuccess={vi.fn()} />)
}

async function elegirEmpresa(user, nombre) {
  const input = screen.getByPlaceholderText(/Buscar empresa/)
  await user.click(input)
  await user.click(await screen.findByRole('button', { name: new RegExp(nombre) }))
}

async function completarCamposBase(user) {
  await user.type(screen.getByPlaceholderText('Ej: Ibagué'), 'Ibagué')
  await user.type(screen.getByPlaceholderText('Calle, barrio, instalación...'), 'Cra 5 #10-20')
  await user.type(screen.getByPlaceholderText('Ej: 2'), '2')
  await user.type(screen.getByPlaceholderText('Ej: 50'), '40')
  await user.selectOptions(document.querySelector('select[name="tipo_publico"]'), 'Adultos')
  await user.selectOptions(document.querySelector('select[name="tipo_servicio"]'), 'Dance Ball Fit')
  const fecha = document.querySelector('input[name="fecha_evento"]')
  await user.clear(fecha)
  await user.type(fecha, '2027-01-20')
  const horas = screen.getAllByRole('combobox').filter((el) => el.querySelector('option[value="6"]'))
  await user.selectOptions(horas[0], '6')
  await user.click(screen.getAllByRole('button', { name: 'PM' })[0])
  await user.selectOptions(horas[1], '7')
  await user.click(screen.getAllByRole('button', { name: 'PM' })[1])
}

describe('SolicitudModal — contacto automático de empresas', () => {
  beforeEach(() => {
    mockMatchMedia()
    api.get.mockReset()
    api.post.mockReset()
    api.post.mockResolvedValue({ data: { id: 1 } })
    authState.user = {
      username: 'jennifer',
      cargo: 'Secretaria de Recreación',
      is_admin: true,
    }
  })

  it('oculta los inputs y muestra el resumen cuando la empresa tiene contacto', async () => {
    const user = userEvent.setup()
    api.get.mockImplementation((url) => {
      if (url === '/empresas/' || url.startsWith('/empresas')) {
        return Promise.resolve({ data: [empresaConContacto] })
      }
      return Promise.resolve({ data: [] })
    })
    renderModal()
    await elegirEmpresa(user, 'Hotel Estelar Altamira')

    expect(await screen.findByTestId('contacto-automatico')).toHaveTextContent('Contacto de la empresa:')
    expect(screen.getByTestId('contacto-automatico')).toHaveTextContent('María López')
    expect(screen.getByTestId('contacto-automatico')).toHaveTextContent('3001234567')
    expect(screen.getByRole('button', { name: 'Cambiar para este evento' })).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Nombre completo')).toBeNull()
    expect(screen.queryByPlaceholderText('3XX XXX XXXX o correo')).toBeNull()
    expect(screen.queryByPlaceholderText('Opcional')).toBeNull()
  })

  it('al pulsar Cambiar para este evento despliega los inputs y el enlace para volver', async () => {
    const user = userEvent.setup()
    api.get.mockResolvedValue({ data: [empresaConContacto] })
    renderModal()
    await elegirEmpresa(user, 'Hotel Estelar Altamira')
    await user.click(await screen.findByRole('button', { name: 'Cambiar para este evento' }))

    expect(screen.getByPlaceholderText('Nombre completo')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('3XX XXX XXXX o correo')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Opcional')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Volver al contacto de la empresa' })).toBeInTheDocument()
    expect(screen.queryByTestId('contacto-automatico')).toBeNull()
  })

  it('muestra inputs obligatorios si la empresa no tiene contacto o el solicitante es afiliado', async () => {
    const user = userEvent.setup()
    api.get.mockResolvedValue({ data: [empresaSinContacto] })
    renderModal()
    await elegirEmpresa(user, 'Empresa Sin Contacto')

    expect(screen.getByPlaceholderText('Nombre completo')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('3XX XXX XXXX o correo')).toBeInTheDocument()
    expect(screen.queryByTestId('contacto-automatico')).toBeNull()

    await user.click(screen.getByTestId('tipo-cliente-afiliado'))
    expect(screen.getByPlaceholderText('Nombre completo')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('3XX XXX XXXX o correo')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cambiar para este evento' })).toBeNull()
  })

  it('el Promotor con tiene_contacto oculta inputs, no muestra PII y puede enviar', async () => {
    const user = userEvent.setup()
    authState.user = {
      username: 'promotor1',
      cargo: 'Promotor Comercial',
      is_promotor: true,
    }
    api.get.mockImplementation((url) => {
      if (url === '/empresas/catalogo') {
        return Promise.resolve({ data: [catalogoPromotor] })
      }
      if (url === '/empresas/catalogo/11/sedes') {
        return Promise.resolve({
          data: { id: 11, nombre: 'Hotel Estelar Altamira', tiene_contacto: true, sucursales: [] },
        })
      }
      return Promise.resolve({ data: [] })
    })
    renderModal()
    await elegirEmpresa(user, 'Hotel Estelar Altamira')

    const resumen = await screen.findByTestId('contacto-automatico')
    expect(resumen).toHaveTextContent('Contacto tomado automáticamente de la empresa registrada')
    expect(resumen).not.toHaveTextContent('María López')
    expect(resumen).not.toHaveTextContent('3001234567')
    expect(screen.queryByPlaceholderText('Nombre completo')).toBeNull()

    await completarCamposBase(user)
    await user.click(screen.getByRole('button', { name: 'Enviar Solicitud' }))

    await waitFor(() => {
      expect(api.post).toHaveBeenCalled()
    })
    const payload = api.post.mock.calls[0][1]
    expect(payload.empresa_id).toBe(11)
    expect(payload.contacto).toBe('')
    expect(payload.telefono_email).toBe('')
    expect(screen.queryByText('Indica la persona de contacto')).toBeNull()
    expect(screen.queryByText('Indica un teléfono o email')).toBeNull()
  })
})
