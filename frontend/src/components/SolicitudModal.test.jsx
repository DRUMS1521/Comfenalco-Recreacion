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
  municipio: '',
  direccion: '',
  sucursales: [],
}

const sucursalAlkosto = {
  id: 1,
  activa: true,
  municipio: 'Alpujarra',
  direccion: 'Cra 14 n 75 a 29',
  persona_contacto: 'prueba',
  celular: '3001568793',
  etiqueta: 'Sucursal 1',
  tiene_contacto: true,
  tiene_ubicacion: true,
}

const empresaAlkostoIbague = {
  id: 25,
  nombre: 'Alkosto Ibagué',
  nit: '890.900.943-1',
  municipio: null,
  direccion: null,
  persona_contacto: null,
  celular: null,
  sucursales: [sucursalAlkosto],
  sucursales_activas_count: 1,
}

function mockEmpresasDetalle(empresas) {
  api.get.mockImplementation((url) => {
    const path = String(url)
    const detalle = path.match(/^\/empresas\/(\d+)$/)
    if (detalle) {
      const empresa = empresas.find((item) => item.id === Number(detalle[1]))
      return Promise.resolve({ data: empresa || {} })
    }
    if (path === '/empresas/' || path.startsWith('/empresas')) {
      return Promise.resolve({ data: empresas })
    }
    return Promise.resolve({ data: [] })
  })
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

async function completarPaso1Manual(user) {
  if (screen.queryByPlaceholderText('Ej: Ibagué')) {
    await user.type(screen.getByPlaceholderText('Ej: Ibagué'), 'Ibagué')
  }
  if (screen.queryByPlaceholderText('Calle, barrio, instalación...')) {
    await user.type(screen.getByPlaceholderText('Calle, barrio, instalación...'), 'Cra 5 #10-20')
  }
  if (screen.queryByPlaceholderText('Nombre completo')) {
    await user.type(screen.getByPlaceholderText('Nombre completo'), 'Ana Pérez')
  }
  if (screen.queryByPlaceholderText('3XX XXX XXXX o correo')) {
    await user.type(screen.getByPlaceholderText('3XX XXX XXXX o correo'), '3001112233')
  }
}

async function completarPaso2(user) {
  await user.click(screen.getByRole('button', { name: 'Siguiente →' }))
  await user.type(screen.getByPlaceholderText('Ej: 2'), '2')
  await user.type(screen.getByPlaceholderText('Ej: 50'), '40')
  await user.selectOptions(document.querySelector('select[name="tipo_publico"]'), 'Adultos')
  await user.selectOptions(document.querySelector('select[name="tipo_servicio"]'), 'Dance Ball Fit')
}

async function completarPaso3(user) {
  await user.click(screen.getByRole('button', { name: 'Siguiente →' }))
  const fecha = document.querySelector('input[name="fecha_evento"]')
  await user.clear(fecha)
  await user.type(fecha, '2027-01-20')
  const horas = screen.getAllByRole('combobox').filter((el) => el.querySelector('option[value="6"]'))
  await user.selectOptions(horas[0], '6')
  await user.click(screen.getAllByRole('button', { name: 'PM' })[0])
  await user.selectOptions(horas[1], '7')
  await user.click(screen.getAllByRole('button', { name: 'PM' })[1])
}

async function completarCamposBase(user, { ubicacionManual = true } = {}) {
  if (ubicacionManual) await completarPaso1Manual(user)
  await completarPaso2(user)
  await completarPaso3(user)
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

  it('al abrir en Empresarial sin empresa no muestra mapa ni campos vacíos de dirección', () => {
    api.get.mockResolvedValue({ data: [] })
    renderModal()
    expect(screen.getByTestId('selector-tipo-cliente')).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/Buscar empresa/)).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Ej: Ibagué')).toBeNull()
    expect(screen.queryByPlaceholderText('Calle, barrio, instalación...')).toBeNull()
    expect(screen.queryByPlaceholderText('Nombre completo')).toBeNull()
    expect(screen.queryByTestId('mapa-mock')).toBeNull()
    expect(screen.queryByTestId('ubicar-en-el-mapa')).toBeNull()
    expect(screen.queryByTestId('datos-empresa-resumen')).toBeNull()
  })

  it('oculta ubicación y contacto y muestra la tarjeta resumen unificada', async () => {
    const user = userEvent.setup()
    mockEmpresasDetalle([empresaConContacto])
    renderModal()
    await elegirEmpresa(user, 'Hotel Estelar Altamira')

    const resumen = await screen.findByTestId('datos-empresa-resumen')
    expect(resumen).toHaveTextContent('Hotel Estelar Altamira')
    expect(resumen).toHaveTextContent('Sede principal')
    expect(resumen).toHaveTextContent('Ibagué')
    expect(resumen).toHaveTextContent('Cra 5 # 12-40')
    expect(resumen).toHaveTextContent('María López')
    expect(resumen).toHaveTextContent('3001234567')
    expect(screen.getByRole('button', { name: 'Modificar dirección / datos' })).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Ej: Ibagué')).toBeNull()
    expect(screen.queryByPlaceholderText('Calle, barrio, instalación...')).toBeNull()
    expect(screen.queryByTestId('mapa-mock')).toBeNull()
    expect(screen.queryByTestId('ubicar-en-el-mapa')).toBeNull()
    expect(screen.queryByPlaceholderText('Nombre completo')).toBeNull()
    expect(screen.queryByPlaceholderText('3XX XXX XXXX o correo')).toBeNull()
    expect(screen.queryByPlaceholderText('Opcional')).toBeNull()
    expect(screen.queryByTestId('pregunta-guardar-datos-empresa')).toBeNull()
  })

  it('si la sede principal está vacía autoselecciona la sucursal activa con dirección y contacto', async () => {
    const user = userEvent.setup()
    mockEmpresasDetalle([empresaAlkostoIbague])
    renderModal()
    await elegirEmpresa(user, 'Alkosto Ibagué')

    await screen.findByTestId('datos-empresa-resumen')
    expect(document.querySelector('select[name="sede"]')).toHaveValue('1')
    const resumen = await screen.findByTestId('datos-empresa-resumen')
    expect(resumen).toHaveTextContent('Alkosto Ibagué')
    expect(resumen).toHaveTextContent('Alpujarra')
    expect(resumen).toHaveTextContent('Cra 14 n 75 a 29')
    expect(resumen).toHaveTextContent('prueba')
    expect(resumen).toHaveTextContent('3001568793')
    expect(screen.queryByPlaceholderText('Ej: Ibagué')).toBeNull()
    expect(screen.queryByTestId('mapa-mock')).toBeNull()
    expect(screen.queryByTestId('ubicar-en-el-mapa')).toBeNull()
    expect(screen.getByRole('button', { name: 'Modificar dirección / datos' })).toBeInTheDocument()
  })

  it('al pulsar Modificar dirección / datos despliega inputs y la pregunta de guardar sin abrir el mapa', async () => {
    const user = userEvent.setup()
    mockEmpresasDetalle([empresaConContacto])
    renderModal()
    await elegirEmpresa(user, 'Hotel Estelar Altamira')
    await user.click(await screen.findByRole('button', { name: 'Modificar dirección / datos' }))

    expect(screen.getByPlaceholderText('Ej: Ibagué')).toHaveValue('Ibagué')
    expect(screen.getByPlaceholderText('Calle, barrio, instalación...')).toHaveValue('Cra 5 # 12-40')
    expect(screen.getByPlaceholderText('Nombre completo')).toHaveValue('María López')
    expect(screen.getByPlaceholderText('3XX XXX XXXX o correo')).toHaveValue('3001234567')
    expect(screen.getByPlaceholderText('Opcional')).toBeInTheDocument()
    expect(screen.queryByTestId('mapa-mock')).toBeNull()
    expect(screen.getByTestId('ubicar-en-el-mapa')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Volver a los datos registrados' })).toBeInTheDocument()
    expect(screen.queryByTestId('datos-empresa-resumen')).toBeNull()
    expect(screen.getByText('¿Quieres guardar estos cambios en esta empresa / sucursal?')).toBeInTheDocument()
    expect(screen.getByTestId('guardar-solo-evento')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('guardar-actualizar-empresa')).toHaveTextContent('Guardar y actualizar en Hotel Estelar Altamira')

    await user.click(screen.getByTestId('ubicar-en-el-mapa'))
    expect(screen.getByTestId('mapa-mock')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Volver a los datos registrados' }))
    expect(await screen.findByTestId('datos-empresa-resumen')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Nombre completo')).toBeNull()
    expect(screen.queryByTestId('pregunta-guardar-datos-empresa')).toBeNull()
    expect(screen.queryByTestId('mapa-mock')).toBeNull()
  })

  it('al elegir actualizar la empresa envía actualizar_datos_empresa en el payload', async () => {
    const user = userEvent.setup()
    mockEmpresasDetalle([empresaConContacto])
    renderModal()
    await elegirEmpresa(user, 'Hotel Estelar Altamira')
    await user.click(await screen.findByRole('button', { name: 'Modificar dirección / datos' }))
    await user.clear(screen.getByPlaceholderText('Calle, barrio, instalación...'))
    await user.type(screen.getByPlaceholderText('Calle, barrio, instalación...'), 'Cra 8 # 20-10')
    await user.click(screen.getByTestId('guardar-actualizar-empresa'))
    await completarCamposBase(user, { ubicacionManual: false })
    await user.click(screen.getByRole('button', { name: 'Crear solicitud' }))

    await waitFor(() => {
      expect(api.post).toHaveBeenCalled()
    })
    const payload = api.post.mock.calls[0][1]
    expect(payload.actualizar_datos_empresa).toBe(true)
    expect(payload.direccion).toBe('Cra 8 # 20-10')
    expect(payload.empresa_id).toBe(11)
  })

  it('si falta la dirección muestra ciudad y dirección sin mapa, y Ubicar en el mapa lo despliega', async () => {
    const user = userEvent.setup()
    mockEmpresasDetalle([empresaSinDireccion])
    renderModal()
    await elegirEmpresa(user, 'Empresa Sin Direccion')

    expect(screen.queryByTestId('datos-empresa-resumen')).toBeNull()
    expect(screen.getByPlaceholderText('Ej: Ibagué')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Calle, barrio, instalación...')).toBeInTheDocument()
    expect(screen.queryByTestId('mapa-mock')).toBeNull()
    expect(screen.getByTestId('ubicar-en-el-mapa')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Nombre completo')).toHaveValue('María López')
    expect(screen.getByText('¿Quieres guardar estos cambios en esta empresa / sucursal?')).toBeInTheDocument()
    expect(screen.getByTestId('guardar-solo-evento')).toHaveAttribute('aria-checked', 'true')

    await user.click(screen.getByTestId('ubicar-en-el-mapa'))
    expect(screen.getByTestId('mapa-mock')).toBeInTheDocument()
    await user.click(screen.getByTestId('ubicar-en-el-mapa'))
    expect(screen.queryByTestId('mapa-mock')).toBeNull()
  })

  it('al cambiar de sucursal resetea el override y actualiza la tarjeta', async () => {
    const user = userEvent.setup()
    mockEmpresasDetalle([empresaConSucursal])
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
    mockEmpresasDetalle([empresaSinContacto])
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
    expect(screen.queryByTestId('mapa-mock')).toBeNull()
    expect(screen.getByTestId('ubicar-en-el-mapa')).toBeInTheDocument()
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
    await user.click(screen.getByRole('button', { name: 'Crear solicitud' }))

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

describe('SolicitudModal — formulario en 3 pasos y autocompletado', () => {
  const empresaClinica = {
    ...empresaConContacto,
    id: 31,
    nombre: 'Clínica Tolima',
    nit: '890.700.123-4',
    municipio: 'Ibagué',
  }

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
    mockEmpresasDetalle([empresaClinica, empresaConContacto])
  })

  it('avanza Paso 1 → Paso 2 → Paso 3 y crea la solicitud', async () => {
    const user = userEvent.setup()
    renderModal()
    expect(screen.getByTestId('paso-1')).toHaveAttribute('aria-current', 'step')
    await elegirEmpresa(user, 'Hotel Estelar Altamira')
    await user.click(screen.getByRole('button', { name: 'Siguiente →' }))
    expect(screen.getByTestId('tipo-actividad').tagName).toBe('SELECT')
    expect(screen.getByText('Tipo de actividad')).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText('Ej: 2'), '2')
    await user.type(screen.getByPlaceholderText('Ej: 50'), '40')
    await user.selectOptions(document.querySelector('select[name="tipo_publico"]'), 'Adultos')
    await user.selectOptions(screen.getByTestId('tipo-actividad'), 'Dance Ball Fit')
    await user.click(screen.getByRole('button', { name: 'Siguiente →' }))
    expect(screen.getByTestId('resumen-solicitud')).toHaveTextContent('Hotel Estelar Altamira')
    expect(screen.getByTestId('resumen-solicitud')).toHaveTextContent('Dance Ball Fit')
    const fecha = document.querySelector('input[name="fecha_evento"]')
    await user.clear(fecha)
    await user.type(fecha, '2027-01-20')
    const horas = screen.getAllByRole('combobox').filter((el) => el.querySelector('option[value="6"]'))
    await user.selectOptions(horas[0], '6')
    await user.click(screen.getAllByRole('button', { name: 'PM' })[0])
    await user.selectOptions(horas[1], '7')
    await user.click(screen.getAllByRole('button', { name: 'PM' })[1])
    await user.click(screen.getByRole('button', { name: 'Crear solicitud' }))
    await waitFor(() => {
      expect(api.post).toHaveBeenCalled()
    })
    expect(api.post.mock.calls[0][1].empresa_id).toBe(11)
  })

  it('no deja avanzar si faltan obligatorios del paso actual', async () => {
    const user = userEvent.setup()
    renderModal()
    await user.click(screen.getByRole('button', { name: 'Siguiente →' }))
    expect(screen.getByText('Selecciona la empresa solicitante')).toBeInTheDocument()
    expect(screen.getByTestId('paso-1')).toHaveAttribute('aria-current', 'step')
    expect(screen.queryByTestId('tipo-actividad')).toBeNull()

    await elegirEmpresa(user, 'Hotel Estelar Altamira')
    await user.click(screen.getByRole('button', { name: 'Siguiente →' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente →' }))
    expect(screen.getByText('La cantidad de recreadores debe ser mayor a 0')).toBeInTheDocument()
    expect(screen.getByTestId('tipo-actividad')).toBeInTheDocument()
  })

  it('filtra empresas por nombre con tildes, por NIT y permite teclado y limpiar', async () => {
    const user = userEvent.setup()
    renderModal()
    const input = screen.getByPlaceholderText(/Buscar empresa/)

    await user.click(input)
    await user.type(input, 'clinica')
    expect(await screen.findByRole('button', { name: /Clínica Tolima/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Hotel Estelar Altamira/ })).toBeNull()
    expect(screen.getByText(/NIT 890.700.123-4/)).toBeInTheDocument()
    expect(screen.getByText(/Ibagué/)).toBeInTheDocument()

    await user.clear(input)
    await user.type(input, '890700')
    expect(await screen.findByRole('button', { name: /Clínica Tolima/ })).toBeInTheDocument()

    await user.clear(input)
    await user.type(input, '890.700-1')
    expect(await screen.findByRole('button', { name: /Clínica Tolima/ })).toBeInTheDocument()

    await user.keyboard('{ArrowDown}{Enter}')
    expect(await screen.findByTestId('datos-empresa-resumen')).toBeInTheDocument()
    expect(input).toHaveValue('Clínica Tolima')

    await user.click(screen.getByTestId('empresa-autocomplete-limpiar'))
    expect(input).toHaveValue('')
    expect(screen.queryByTestId('datos-empresa-resumen')).toBeNull()

    await user.click(input)
    await user.click(await screen.findByRole('button', { name: /Hotel Estelar Altamira/ }))
    expect(await screen.findByTestId('datos-empresa-resumen')).toHaveTextContent('Ibagué')
  })

  it('despliega la lista de empresas dentro del cuerpo del modal y deja visibles Cancelar y Siguiente', async () => {
    const user = userEvent.setup()
    renderModal()
    const input = screen.getByPlaceholderText(/Buscar empresa/)
    await user.click(input)

    const lista = await screen.findByTestId('empresa-sugerencias')
    const cuerpo = document.querySelector('.modal-panel-body')
    const panel = document.querySelector('.modal-panel')
    expect(cuerpo).toBeTruthy()
    expect(cuerpo.contains(lista)).toBe(true)
    expect(panel.contains(lista)).toBe(true)
    expect(lista.parentElement).not.toBe(document.body)
    expect(lista.className).toContain('max-h-56')
    expect(lista.className).toContain('overflow-y-auto')
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Siguiente →' })).toBeVisible()

    const primera = lista.querySelector('[role="option"] button')
    expect(primera).toBeTruthy()
    expect(primera).toBeVisible()
    await user.click(primera)
    expect(await screen.findByTestId('datos-empresa-resumen')).toBeInTheDocument()
    expect(screen.queryByTestId('mapa-mock')).toBeNull()
  })

  it('en edición los 3 pasos se pueden abrir directo desde el stepper', async () => {
    const user = userEvent.setup()
    render(
      <SolicitudModal
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        modo="corregir"
        solicitud={{
          id: 9,
          tipo_cliente: 'empresarial',
          empresa: 'Hotel Estelar Altamira',
          empresa_id: 11,
          fecha_evento: '2027-02-10',
          hora_inicio: '18:00',
          hora_fin: '19:00',
          ciudad: 'Ibagué',
          direccion: 'Cra 5 # 12-40',
          cantidad_recreadores: 2,
          cantidad_personas: 40,
          tipo_publico: 'Adultos',
          tipo_servicio: 'Dance Ball Fit',
          contacto: 'María López',
          telefono_email: '3001234567',
        }}
      />,
    )
    expect(screen.getByTestId('paso-2')).not.toBeDisabled()
    expect(screen.getByTestId('paso-3')).not.toBeDisabled()
    await user.click(screen.getByTestId('paso-2'))
    expect(screen.getByTestId('tipo-actividad')).toHaveValue('Dance Ball Fit')
    await user.click(screen.getByTestId('paso-3'))
    expect(document.querySelector('input[name="fecha_evento"]')).toHaveValue('2027-02-10')
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeInTheDocument()
    await user.click(screen.getByTestId('paso-1'))
    expect(screen.getByPlaceholderText(/Buscar empresa/)).toBeInTheDocument()
  })

  it('el Coordinador de Deportes elige modalidad y ve el formulario compacto entre áreas', async () => {
    const user = userEvent.setup()
    authState.user = {
      username: 'deportes1',
      full_name: 'Laura Deportes',
      cargo: 'Coordinador de Deportes',
      is_solicitante_area: true,
    }
    renderModal()
    expect(screen.getByTestId('selector-modalidad-deportes')).toBeInTheDocument()
    expect(screen.getByTestId('modalidad-deportes-empresa')).toHaveTextContent('Para empresa')
    expect(screen.getByTestId('modalidad-deportes-entre_areas')).toHaveTextContent('Entre áreas (Comfenalco)')
    expect(screen.queryByPlaceholderText(/Buscar empresa/)).toBeNull()
    expect(screen.getByTestId('solicitud-modal-panel').className).toContain('max-w-lg')
    expect(screen.getByTestId('solicitud-modal-panel').className).not.toContain('max-w-3xl')
    expect(screen.getByTestId('selector-modalidad-deportes').className).toContain('grid-cols-1')
    expect(screen.getByTestId('selector-modalidad-deportes').className).not.toContain('sm:grid-cols-2')
    expect(screen.getByRole('button', { name: 'Cancelar' }).className).toContain('bg-[#DC2626]')

    await user.click(screen.getByTestId('modalidad-deportes-entre_areas'))
    expect(screen.getByTestId('form-entre-areas')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText(/Buscar empresa/)).toBeNull()
    expect(screen.queryByText(/NIT/)).toBeNull()
    expect(screen.getByPlaceholderText('Parque Deportivo, Coliseo, Piscina...')).toBeInTheDocument()
    expect(screen.getByTestId('tipo-publico-entre-areas')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Laura Deportes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Crear solicitud' })).toBeInTheDocument()
    expect(screen.getByTestId('solicitud-modal-panel').className).toContain('max-w-3xl')
    expect(screen.getByTestId('solicitud-modal-panel').className).not.toContain('max-w-lg')
  })

  it('el selector de modalidad de Deportes usa ancho compacto y vuelve al formulario al elegir', async () => {
    const user = userEvent.setup()
    authState.user = {
      username: 'deportes1',
      full_name: 'Laura Deportes',
      cargo: 'Coordinador de Deportes',
      is_solicitante_area: true,
    }
    renderModal()
    const panel = screen.getByTestId('solicitud-modal-panel')
    expect(panel).toHaveAttribute('data-ancho', 'compacto')
    expect(panel.className).toContain('max-w-lg')
    expect(panel.className).not.toContain('max-w-3xl')
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Siguiente →' })).toBeNull()

    await user.click(screen.getByTestId('modalidad-deportes-empresa'))
    expect(panel).toHaveAttribute('data-ancho', 'formulario')
    expect(panel.className).toContain('max-w-3xl')
    expect(panel.className).not.toContain('max-w-lg')
    expect(screen.getByPlaceholderText(/Buscar empresa/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Siguiente →' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cambiar modalidad' }))
    expect(panel).toHaveAttribute('data-ancho', 'compacto')
    expect(panel.className).toContain('max-w-lg')
    expect(panel.className).not.toContain('max-w-3xl')
    expect(screen.getByTestId('selector-modalidad-deportes')).toBeInTheDocument()
  })

  it('Turismo no ve el selector Para empresa / Entre áreas', () => {
    authState.user = {
      username: 'turismo1',
      full_name: 'Área Turismo',
      cargo: 'Turismo',
      is_solicitante_area: true,
    }
    renderModal()
    expect(screen.queryByTestId('selector-modalidad-deportes')).toBeNull()
    expect(screen.getByTestId('solicitud-evento-interno')).toBeInTheDocument()
  })
})
