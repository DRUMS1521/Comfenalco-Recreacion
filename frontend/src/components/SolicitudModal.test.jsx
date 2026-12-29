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

const sucursalHotel = {
  id: 21,
  activa: true,
  municipio: 'Espinal',
  direccion: 'Calle 60 # 8-15',
  persona_contacto: 'Carlos Ruiz',
  celular: '3109876543',
  etiqueta: 'Sucursal 1',
  tiene_contacto: true,
  tiene_ubicacion: true,
}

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

const empresaConSucursal = {
  ...empresaConContacto,
  sucursales: [sucursalHotel],
  sucursales_activas_count: 1,
}

const empresaSinContacto = {
  ...empresaConContacto,
  id: 12,
  nombre: 'Empresa Sin Contacto',
  persona_contacto: '',
  celular: '',
}

const empresaSinDireccion = {
  ...empresaConContacto,
  id: 13,
  nombre: 'Empresa Sin Direccion',
  direccion: '',
}

const catalogoPromotor = {
  id: 11,
  nombre: 'Hotel Estelar Altamira',
  tiene_contacto: true,
  tiene_ubicacion: true,
  municipio: 'Ibagué',
  direccion: 'Cra 5 # 12-40',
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

async function completarCamposBase(user, { ubicacionManual = true } = {}) {
  if (ubicacionManual) {
    await user.type(screen.getByPlaceholderText('Ej: Ibagué'), 'Ibagué')
    await user.type(screen.getByPlaceholderText('Calle, barrio, instalación...'), 'Cra 5 #10-20')
  }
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

describe('SolicitudModal — datos automáticos de empresas', () => {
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

  it('oculta ubicación y contacto y muestra la tarjeta resumen unificada', async () => {
    const user = userEvent.setup()
    api.get.mockImplementation((url) => {
      if (url === '/empresas/' || url.startsWith('/empresas')) {
        return Promise.resolve({ data: [empresaConContacto] })
      }
      return Promise.resolve({ data: [] })
    })
    renderModal()
    await elegirEmpresa(user, 'Hotel Estelar Altamira')

    const resumen = await screen.findByTestId('datos-empresa-resumen')
    expect(resumen).toHaveTextContent('Datos de la empresa / sucursal')
    expect(resumen).toHaveTextContent('Ibagué')
    expect(resumen).toHaveTextContent('Cra 5 # 12-40')
    expect(resumen).toHaveTextContent('María López')
    expect(resumen).toHaveTextContent('3001234567')
    expect(screen.getByRole('button', { name: 'Modificar dirección / datos' })).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Ej: Ibagué')).toBeNull()
    expect(screen.queryByPlaceholderText('Calle, barrio, instalación...')).toBeNull()
    expect(screen.queryByTestId('mapa-mock')).toBeNull()
    expect(screen.queryByPlaceholderText('Nombre completo')).toBeNull()
    expect(screen.queryByPlaceholderText('3XX XXX XXXX o correo')).toBeNull()
    expect(screen.queryByPlaceholderText('Opcional')).toBeNull()
    expect(screen.queryByTestId('pregunta-guardar-datos-empresa')).toBeNull()
  })

  it('al pulsar Modificar dirección / datos despliega inputs, mapa y la pregunta de guardar', async () => {
    const user = userEvent.setup()
    api.get.mockResolvedValue({ data: [empresaConContacto] })
    renderModal()
    await elegirEmpresa(user, 'Hotel Estelar Altamira')
    await user.click(await screen.findByRole('button', { name: 'Modificar dirección / datos' }))

    expect(screen.getByPlaceholderText('Ej: Ibagué')).toHaveValue('Ibagué')
    expect(screen.getByPlaceholderText('Calle, barrio, instalación...')).toHaveValue('Cra 5 # 12-40')
    expect(screen.getByPlaceholderText('Nombre completo')).toHaveValue('María López')
    expect(screen.getByPlaceholderText('3XX XXX XXXX o correo')).toHaveValue('3001234567')
    expect(screen.getByPlaceholderText('Opcional')).toBeInTheDocument()
    expect(screen.getByTestId('mapa-mock')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Volver a los datos registrados' })).toBeInTheDocument()
    expect(screen.queryByTestId('datos-empresa-resumen')).toBeNull()
    expect(screen.getByText('¿Quieres guardar estos cambios en esta empresa / sucursal?')).toBeInTheDocument()
    expect(screen.getByTestId('guardar-solo-evento')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('guardar-actualizar-empresa')).toHaveTextContent('Guardar y actualizar en Hotel Estelar Altamira')

    await user.click(screen.getByRole('button', { name: 'Volver a los datos registrados' }))
    expect(await screen.findByTestId('datos-empresa-resumen')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Nombre completo')).toBeNull()
    expect(screen.queryByTestId('pregunta-guardar-datos-empresa')).toBeNull()
  })

  it('al elegir actualizar la empresa envía actualizar_datos_empresa en el payload', async () => {
    const user = userEvent.setup()
    api.get.mockResolvedValue({ data: [empresaConContacto] })
    renderModal()
    await elegirEmpresa(user, 'Hotel Estelar Altamira')
    await user.click(await screen.findByRole('button', { name: 'Modificar dirección / datos' }))
    await user.clear(screen.getByPlaceholderText('Calle, barrio, instalación...'))
    await user.type(screen.getByPlaceholderText('Calle, barrio, instalación...'), 'Cra 8 # 20-10')
    await user.click(screen.getByTestId('guardar-actualizar-empresa'))
    await completarCamposBase(user, { ubicacionManual: false })
    await user.click(screen.getByRole('button', { name: 'Enviar Solicitud' }))

    await waitFor(() => {
      expect(api.post).toHaveBeenCalled()
    })
    const payload = api.post.mock.calls[0][1]
    expect(payload.actualizar_datos_empresa).toBe(true)
    expect(payload.direccion).toBe('Cra 8 # 20-10')
    expect(payload.empresa_id).toBe(11)
  })

  it('si falta la dirección muestra ciudad, dirección y mapa sin pasar por la tarjeta', async () => {
    const user = userEvent.setup()
    api.get.mockResolvedValue({ data: [empresaSinDireccion] })
    renderModal()
    await elegirEmpresa(user, 'Empresa Sin Direccion')

    expect(screen.queryByTestId('datos-empresa-resumen')).toBeNull()
    expect(screen.getByPlaceholderText('Ej: Ibagué')).toHaveValue('Ibagué')
    expect(screen.getByPlaceholderText('Calle, barrio, instalación...')).toBeInTheDocument()
    expect(screen.getByTestId('mapa-mock')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Nombre completo')).toHaveValue('María López')
    expect(screen.getByText('¿Quieres guardar estos cambios en esta empresa / sucursal?')).toBeInTheDocument()
    expect(screen.getByTestId('guardar-solo-evento')).toHaveAttribute('aria-checked', 'true')
  })

  it('al cambiar de sucursal resetea el override y actualiza la tarjeta', async () => {
    const user = userEvent.setup()
    api.get.mockResolvedValue({ data: [empresaConSucursal] })
    renderModal()
    await elegirEmpresa(user, 'Hotel Estelar Altamira')
    await user.click(await screen.findByRole('button', { name: 'Modificar dirección / datos' }))
    expect(screen.getByPlaceholderText('Nombre completo')).toBeInTheDocument()

    await user.selectOptions(document.querySelector('select[name="sede"]'), '21')
    const resumen = await screen.findByTestId('datos-empresa-resumen')
    expect(resumen).toHaveTextContent('Espinal')
    expect(resumen).toHaveTextContent('Calle 60 # 8-15')
    expect(resumen).toHaveTextContent('Carlos Ruiz')
    expect(screen.queryByPlaceholderText('Nombre completo')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Volver a los datos registrados' })).toBeNull()
  })

  it('muestra inputs obligatorios si la empresa no tiene contacto o el solicitante es afiliado', async () => {
    const user = userEvent.setup()
    api.get.mockResolvedValue({ data: [empresaSinContacto] })
    renderModal()
    await elegirEmpresa(user, 'Empresa Sin Contacto')

    expect(screen.getByPlaceholderText('Nombre completo')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('3XX XXX XXXX o correo')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Ej: Ibagué')).toBeNull()

    await user.click(screen.getByTestId('tipo-cliente-afiliado'))
    expect(screen.getByPlaceholderText('Ej: Ibagué')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Calle, barrio, instalación...')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Nombre completo')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('3XX XXX XXXX o correo')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Modificar dirección / datos' })).toBeNull()
  })

  it('Jefe de Recreación y Super Admin ven el selector de tipo de solicitante', async () => {
    api.get.mockResolvedValue({ data: [] })
    authState.user = {
      username: 'adriana.barbosa',
      cargo: 'Jefe de Recreación',
      is_admin: true,
      is_super_admin: true,
    }
    const { unmount } = renderModal()
    expect(screen.getByTestId('selector-tipo-cliente')).toBeInTheDocument()
    expect(screen.getByTestId('tipo-cliente-empresarial')).toBeInTheDocument()
    expect(screen.getByTestId('tipo-cliente-afiliado')).toBeInTheDocument()
    expect(screen.getByTestId('tipo-cliente-particular')).toBeInTheDocument()
    unmount()

    authState.user = {
      username: 'drums',
      cargo: 'Super Admin',
      is_admin: true,
      is_super_admin: true,
    }
    renderModal()
    expect(screen.getByTestId('selector-tipo-cliente')).toBeInTheDocument()
  })

  it('Secretario de Recreación ve el selector y puede elegir Afiliado', async () => {
    const user = userEvent.setup()
    api.get.mockResolvedValue({ data: [] })
    authState.user = {
      username: 'secretario',
      cargo: 'Secretario de Recreación',
      is_admin: true,
    }
    renderModal()
    expect(screen.getByTestId('selector-tipo-cliente')).toBeInTheDocument()
    await user.click(screen.getByTestId('tipo-cliente-afiliado'))
    expect(screen.getByPlaceholderText('Número de cédula')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Nombre y apellidos')).toBeInTheDocument()
  })

  it('el Promotor no ve el selector de tipo de solicitante', () => {
    api.get.mockResolvedValue({ data: [] })
    authState.user = {
      username: 'promotor1',
      cargo: 'Promotor Comercial',
      is_promotor: true,
    }
    renderModal()
    expect(screen.queryByTestId('selector-tipo-cliente')).toBeNull()
  })

  it('Particular muestra siempre cédula, ciudad, dirección, contacto y teléfono', async () => {
    const user = userEvent.setup()
    api.get.mockResolvedValue({ data: [] })
    renderModal()
    await user.click(screen.getByTestId('tipo-cliente-particular'))
    expect(screen.getByPlaceholderText('Número de cédula')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Nombre y apellidos')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Ej: Ibagué')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Calle, barrio, instalación...')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Nombre completo')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('3XX XXX XXXX o correo')).toBeInTheDocument()
    expect(screen.queryByTestId('datos-empresa-resumen')).toBeNull()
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
          data: {
            id: 11,
            nombre: 'Hotel Estelar Altamira',
            tiene_contacto: true,
            tiene_ubicacion: true,
            municipio: 'Ibagué',
            direccion: 'Cra 5 # 12-40',
            sucursales: [],
          },
        })
      }
      return Promise.resolve({ data: [] })
    })
    renderModal()
    await elegirEmpresa(user, 'Hotel Estelar Altamira')

    const resumen = await screen.findByTestId('datos-empresa-resumen')
    expect(resumen).toHaveTextContent('Ibagué')
    expect(resumen).toHaveTextContent('Cra 5 # 12-40')
    expect(resumen).toHaveTextContent('Contacto registrado en la empresa (se adjunta automáticamente)')
    expect(resumen).not.toHaveTextContent('María López')
    expect(resumen).not.toHaveTextContent('3001234567')
    expect(screen.queryByPlaceholderText('Nombre completo')).toBeNull()
    expect(screen.queryByPlaceholderText('Ej: Ibagué')).toBeNull()

    await completarCamposBase(user, { ubicacionManual: false })
    await user.click(screen.getByRole('button', { name: 'Enviar Solicitud' }))

    await waitFor(() => {
      expect(api.post).toHaveBeenCalled()
    })
    const payload = api.post.mock.calls[0][1]
    expect(payload.empresa_id).toBe(11)
    expect(payload.ciudad).toBe('Ibagué')
    expect(payload.direccion).toBe('Cra 5 # 12-40')
    expect(payload.contacto).toBe('')
    expect(payload.telefono_email).toBe('')
    expect(screen.queryByText('Indica la persona de contacto')).toBeNull()
    expect(screen.queryByText('Indica un teléfono o email')).toBeNull()
  })
})
