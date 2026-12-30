import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import InicioHome from './InicioHome'

const apiGet = vi.fn()

vi.mock('../services/api', () => ({
  default: {
    get: (...args) => apiGet(...args),
  },
}))

const authState = { user: { is_admin: true, is_super_admin: true, cargo: 'Jefe de Recreación' } }

vi.mock('../hooks/useAuth', () => ({
  default: () => authState,
}))

const MAPA = {
  hora_local: '11:20 a. m.',
  status: {
    por_programar: 3,
    reprogramaciones: 2,
    sin_recreador: 1,
    actividades: 5,
    actividades_label: 'actividades hoy',
  },
  estaciones: {
    mercadeo: { radicadas: 4, en_validacion: 1, deportes: 1, entre_areas: 1, destino: { tab: 'lista' } },
    torre: { por_programar: 3, sin_recreador: 1, en_agenda: 5, requiere_atencion: true, destino: { tab: 'lista', estado: 'pendiente' } },
    salida: { en_servicio: 8, disponibles: 6, permiso: 2, destino: { tab: 'calendario' } },
    grupo_recreadores: { en_servicio: 8, disponibles: 6, permiso: 2, destino: { tab: 'calendario' } },
    sedes: {
      vacio: false,
      destino: { tab: 'calendario' },
      total: 2,
      sin_recreador: 1,
      items: [
        { solicitud_id: 11, empresa: 'Alpina S.A.', hora_inicio: '09:00', hora_fin: '12:00', badge: 'en_curso' },
        { solicitud_id: 12, empresa: 'Hotel Estelar Altamira', hora_inicio: '14:00', hora_fin: '16:00', badge: 'sin_recreador', alerta_sin_recreador: true },
      ],
    },
    empresas: {
      vacio: false,
      destino: { tab: 'calendario' },
      total: 2,
      sin_recreador: 1,
      items: [
        { solicitud_id: 11, empresa: 'Alpina S.A.', hora_inicio: '09:00', hora_fin: '12:00', badge: 'en_curso' },
        { solicitud_id: 12, empresa: 'Hotel Estelar Altamira', hora_inicio: '14:00', hora_fin: '16:00', badge: 'sin_recreador', alerta_sin_recreador: true },
      ],
    },
    municipios: {
      vacio: false,
      destino: { tab: 'calendario' },
      total: 2,
      sin_recreador: 0,
      items: [{ ciudad: 'Espinal', tipo: 'municipio', count: 2 }],
    },
    destinos_turisticos: {
      vacio: false,
      destino: { tab: 'calendario' },
      total: 1,
      sin_recreador: 0,
      items: [{ ciudad: 'Prado', tipo: 'turismo', count: 1 }],
    },
    cotizaciones: { pendientes: 3, aprobadas_recientes: 6, destino: { tab: 'cotizaciones' } },
  },
  cables: {
    mercadeo: { volumen: 4, etiqueta: '4 →', alerta: false, sin_recreador: 0 },
    cotizaciones: { volumen: 3, etiqueta: '3 ↔', alerta: false, sin_recreador: 0 },
    grupo: { volumen: 8, etiqueta: '8 despachados ↓', alerta: false, sin_recreador: 0 },
    empresas: { volumen: 2, etiqueta: '! 1 sin recreador', alerta: true, sin_recreador: 1 },
    municipios: { volumen: 2, etiqueta: '2 viajes ↓', alerta: false, sin_recreador: 0 },
    turismo: { volumen: 1, etiqueta: '1 turismo ↓', alerta: false, sin_recreador: 0 },
  },
  inspector: {
    mercadeo: { titulo: 'Mercadeo', subtitulo: '4 radicadas', alertas: [], items: [], abrir: { tab: 'lista' }, abrir_label: 'Abrir en Solicitudes →' },
    torre: { titulo: 'Torre de Control · Secretaría', subtitulo: '3 por programar', alertas: [], items: [], abrir: { tab: 'lista', estado: 'pendiente' }, abrir_label: 'Abrir en Solicitudes →' },
    cotizaciones: { titulo: 'Cotizaciones', subtitulo: '3 pendientes', alertas: [], items: [{ cotizacion_id: 9, empresa: 'Celsia Tolima', radicado: 'R-1', estado: 'por_cotizar', fecha: '2026-12-31', pax: 40 }], abrir: { tab: 'cotizaciones' }, abrir_label: 'Abrir en Cotizaciones →' },
    grupo_recreadores: { titulo: 'Grupo Recreadores', subtitulo: '8 en servicio', alertas: [], items: [{ id: 4, nombre: 'Gabriel Vaquiro', estado: 'en_servicio' }], abrir: { tab: 'calendario' }, abrir_label: 'Abrir en Calendario →' },
    empresas: {
      titulo: 'Empresas · Ibagué',
      subtitulo: '2 hoy',
      alertas: [{ solicitud_id: 12, empresa: 'Hotel Estelar Altamira', hora_inicio: '14:00', hora_fin: '16:00', fecha: '2026-12-30', badge: 'sin_recreador', alerta_sin_recreador: true }],
      items: [
        { solicitud_id: 12, empresa: 'Hotel Estelar Altamira', hora_inicio: '14:00', hora_fin: '16:00', badge: 'sin_recreador', alerta_sin_recreador: true, ciudad: 'Ibagué', recreadores: 0, cantidad_recreadores: 1 },
        { solicitud_id: 11, empresa: 'Alpina S.A.', hora_inicio: '09:00', hora_fin: '12:00', badge: 'en_curso', ciudad: 'Ibagué', recreadores: 2, cantidad_recreadores: 2 },
      ],
      abrir: { tab: 'lista' },
      abrir_label: 'Abrir en Solicitudes →',
    },
    municipios: { titulo: 'Municipios', subtitulo: '2 viajes', alertas: [], items: [{ solicitud_id: 21, empresa: 'Alcaldía Espinal', ciudad: 'Espinal', hora_inicio: '09:00', hora_fin: '12:00', badge: 'programado' }], abrir: { tab: 'calendario' }, abrir_label: 'Abrir en Calendario →' },
    destinos_turisticos: { titulo: 'Destinos Turísticos', subtitulo: '1 hoy', alertas: [], items: [{ solicitud_id: 22, empresa: 'Turismo Prado', ciudad: 'Prado', hora_inicio: '08:00', hora_fin: '17:00', badge: 'programado' }], abrir: { tab: 'calendario' }, abrir_label: 'Abrir en Calendario →' },
  },
  flujos_recientes: [
    {
      id: 'sol-1-comercial',
      desde: 'mercadeo',
      hacia: 'torre',
      direccion: 'entrante',
      etiqueta: 'Solicitud empresarial validada',
      detalle: 'Alpina S.A.',
      tono: 'emerald',
      timestamp: '2026-12-30T11:20:00-05:00',
    },
    {
      id: 'sol-2-devuelta',
      desde: 'torre',
      hacia: 'mercadeo',
      direccion: 'saliente',
      etiqueta: 'Devuelta por corregir',
      detalle: 'Celsia Tolima',
      tono: 'danger',
      timestamp: '2026-12-30T11:18:00-05:00',
    },
  ],
}

const HOME = {
  usuario: { subtitulo: 'Secretaría' },
  kpis: [],
  timeline: { items: [] },
  bandeja: { total: 0, items: [] },
  cumplimiento: { porcentaje: 0, metricas: [] },
}

function mockViewport(escritorio) {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: query.includes('min-width: 768px') ? escritorio : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

describe('InicioHome · Mapa 2D', () => {
  beforeEach(() => {
    window.localStorage.clear()
    mockViewport(true)
    authState.user = { is_admin: true, is_super_admin: true, cargo: 'Jefe de Recreación' }
    apiGet.mockReset()
    apiGet.mockImplementation((url) => {
      if (url === '/dashboard/mapa-2d') return Promise.resolve({ data: MAPA })
      if (url === '/dashboard/home') return Promise.resolve({ data: HOME })
      return Promise.reject(new Error(`ruta no mockeada: ${url}`))
    })
  })

  it('en escritorio sin preferencia arranca en Vista Clásica y permite pasar a Mapa 2D', async () => {
    const user = userEvent.setup()
    render(<InicioHome onNavigate={() => {}} />)
    expect(await screen.findByTestId('inicio-switch-vista')).toBeInTheDocument()
    const botones = screen.getByTestId('inicio-switch-vista').querySelectorAll('button')
    expect(botones[0]).toHaveTextContent('Vista Clásica')
    expect(botones[1]).toHaveTextContent('Mapa 2D')
    expect(await screen.findByTestId('home-dashboard')).toBeInTheDocument()
    expect(screen.queryByTestId('mapa-operativo-2d')).not.toBeInTheDocument()
    expect(apiGet).toHaveBeenCalledWith('/dashboard/home', expect.anything())
    expect(apiGet.mock.calls.some(([url]) => url === '/dashboard/mapa-2d')).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Mapa 2D' }))
    expect(await screen.findByTestId('mapa-operativo-2d')).toBeInTheDocument()
    expect(screen.getByText('Centro de Comando Operativo')).toBeInTheDocument()
    expect(screen.getByTestId('mapa-2d-estacion-grupo-recreadores')).toHaveTextContent('Grupo Recreadores')
    expect(screen.getByTestId('mapa-2d-estacion-empresas')).toHaveTextContent('Empresas')
    expect(screen.getByTestId('mapa-2d-estacion-municipios')).toHaveTextContent('Municipios')
    expect(screen.getByTestId('mapa-2d-estacion-turismo')).toHaveTextContent('Destinos Turísticos')
    expect(screen.getByTestId('mapa-2d-estacion-torre')).toHaveTextContent('Torre de Control · Secretaría')
    expect(window.localStorage.getItem('comfenalco.inicio.vista')).toBe('mapa2d')
  })

  it('en móvil no muestra el switch y siempre usa Vista Clásica aunque haya mapa2d guardado', async () => {
    mockViewport(false)
    window.localStorage.setItem('comfenalco.inicio.vista', 'mapa2d')
    render(<InicioHome onNavigate={() => {}} />)
    expect(await screen.findByTestId('home-dashboard')).toBeInTheDocument()
    expect(screen.queryByTestId('inicio-switch-vista')).not.toBeInTheDocument()
    expect(screen.queryByTestId('mapa-operativo-2d')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mapa 2D' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Vista Clásica' })).not.toBeInTheDocument()
    await waitFor(() => {
      expect(apiGet).toHaveBeenCalledWith('/dashboard/home', expect.anything())
    })
    expect(apiGet.mock.calls.some(([url]) => url === '/dashboard/mapa-2d')).toBe(false)
  })

  it('abre el inspector lateral al hacer clic en una estación y navega solo con el CTA', async () => {
    window.localStorage.setItem('comfenalco.inicio.vista', 'mapa2d')
    const onNavigate = vi.fn()
    const user = userEvent.setup()
    render(<InicioHome onNavigate={onNavigate} />)
    await screen.findByTestId('mapa-2d-estacion-torre')
    await user.click(screen.getByTestId('mapa-2d-estacion-torre'))
    expect(onNavigate).not.toHaveBeenCalled()
    expect(await screen.findByTestId('mapa-2d-inspector')).toHaveTextContent('Torre de Control · Secretaría')
    await user.click(screen.getByTestId('mapa-2d-inspector-abrir'))
    expect(onNavigate).toHaveBeenCalledWith({ tab: 'lista', estado: 'pendiente' })

    await user.click(screen.getByTestId('mapa-2d-estacion-cotizaciones'))
    expect(screen.getByTestId('mapa-2d-inspector')).toHaveTextContent('Cotizaciones')
    await user.click(screen.getByTestId('mapa-2d-inspector-abrir'))
    expect(onNavigate).toHaveBeenCalledWith({ tab: 'cotizaciones' })

    await user.click(screen.getByTestId('mapa-2d-estacion-empresas'))
    expect(screen.getByTestId('mapa-2d-inspector-alertas')).toHaveTextContent('Hotel Estelar Altamira')
    await user.click(screen.getByTestId('mapa-2d-inspector-cerrar'))
    expect(screen.queryByTestId('mapa-2d-inspector')).not.toBeInTheDocument()
  })

  it('cambia a Vista Clásica y guarda la preferencia', async () => {
    window.localStorage.setItem('comfenalco.inicio.vista', 'mapa2d')
    const user = userEvent.setup()
    render(<InicioHome onNavigate={() => {}} />)
    await screen.findByTestId('mapa-operativo-2d')
    await user.click(screen.getByRole('button', { name: 'Vista Clásica' }))
    expect(await screen.findByTestId('home-dashboard')).toBeInTheDocument()
    expect(window.localStorage.getItem('comfenalco.inicio.vista')).toBe('clasica')
  })

  it('abre y cierra el dock al pulsar la cabecera y Pausa no lo altera', async () => {
    window.localStorage.setItem('comfenalco.inicio.vista', 'mapa2d')
    const user = userEvent.setup()
    render(<InicioHome onNavigate={() => {}} />)
    await screen.findByTestId('mapa-2d-dock-bar')
    expect(screen.queryByTestId('mapa-2d-flujos-lista')).not.toBeInTheDocument()
    expect(screen.getByTestId('mapa-2d-ver-flujo')).toHaveTextContent('Ver flujo')

    await user.click(screen.getByTestId('mapa-2d-flujo-activo'))
    expect(screen.getByTestId('mapa-2d-flujos-lista')).toBeInTheDocument()
    expect(screen.getByTestId('mapa-2d-ver-flujo')).toHaveTextContent('Ocultar')

    await user.click(screen.getByTestId('mapa-2d-dock-bar'))
    expect(screen.queryByTestId('mapa-2d-flujos-lista')).not.toBeInTheDocument()
    expect(screen.getByTestId('mapa-2d-ver-flujo')).toHaveTextContent('Ver flujo')

    await user.click(screen.getByTestId('mapa-2d-pausar-flujo'))
    expect(screen.getByTestId('mapa-2d-pausar-flujo')).toHaveTextContent('Reanudar')
    expect(screen.queryByTestId('mapa-2d-flujos-lista')).not.toBeInTheDocument()
    expect(screen.getByTestId('mapa-2d-ver-flujo')).toHaveTextContent('Ver flujo')

    await user.click(screen.getByTestId('mapa-2d-flujo-activo'))
    expect(screen.getByTestId('mapa-2d-flujos-lista')).toBeInTheDocument()
    await user.click(screen.getByTestId('mapa-2d-pausar-flujo'))
    expect(screen.getByTestId('mapa-2d-pausar-flujo')).toHaveTextContent('Pausa')
    expect(screen.getByTestId('mapa-2d-flujos-lista')).toBeInTheDocument()
    expect(screen.getByTestId('mapa-2d-ver-flujo')).toHaveTextContent('Ocultar')
  })

  it('minimiza el dock de flujos con Ocultar y con Escape', async () => {
    window.localStorage.setItem('comfenalco.inicio.vista', 'mapa2d')
    const user = userEvent.setup()
    render(<InicioHome onNavigate={() => {}} />)
    const boton = await screen.findByTestId('mapa-2d-ver-flujo')
    expect(boton).toHaveTextContent('Ver flujo')
    expect(screen.queryByTestId('mapa-2d-flujos-lista')).not.toBeInTheDocument()

    await user.click(boton)
    expect(screen.getByTestId('mapa-2d-flujos-lista')).toBeInTheDocument()
    expect(screen.getByTestId('mapa-2d-ver-flujo')).toHaveTextContent('Ocultar')

    await user.click(screen.getByTestId('mapa-2d-ver-flujo'))
    expect(screen.queryByTestId('mapa-2d-flujos-lista')).not.toBeInTheDocument()
    expect(screen.getByTestId('mapa-2d-ver-flujo')).toHaveTextContent('Ver flujo')

    await user.click(screen.getByTestId('mapa-2d-ver-flujo'))
    expect(screen.getByTestId('mapa-2d-flujos-lista')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('mapa-2d-flujos-lista')).not.toBeInTheDocument()
    expect(screen.getByTestId('mapa-2d-ver-flujo')).toHaveTextContent('Ver flujo')
  })

  it('muestra el ticker de flujos y los pulsos direccionales', async () => {
    window.localStorage.setItem('comfenalco.inicio.vista', 'mapa2d')
    const user = userEvent.setup()
    render(<InicioHome onNavigate={() => {}} />)
    expect(await screen.findByTestId('mapa-2d-flujos')).toBeInTheDocument()
    expect(screen.getByTestId('mapa-2d-flujo-activo')).toHaveTextContent(
      'Mercadeo → Secretaría · Solicitud empresarial validada',
    )
    const pulsos = screen.getAllByTestId('mapa-2d-pulso')
    expect(pulsos.length).toBeGreaterThan(0)
    expect(pulsos.some((nodo) => nodo.getAttribute('data-direccion') === 'entrante')).toBe(true)
    expect(pulsos.some((nodo) => nodo.getAttribute('data-direccion') === 'saliente')).toBe(true)
    await user.click(screen.getByTestId('mapa-2d-ver-flujo'))
    expect(screen.getByTestId('mapa-2d-flujos-lista')).toHaveTextContent(
      'Secretaría → Mercadeo · Devuelta por corregir',
    )
    await user.click(screen.getByTestId('mapa-2d-pausar-flujo'))
    expect(screen.getByTestId('mapa-2d-pausar-flujo')).toHaveTextContent('Reanudar')
    expect(screen.queryByTestId('mapa-2d-pulso')).not.toBeInTheDocument()
  })

  it('muestra volúmenes en los cables y enciende en rojo el destino con alerta', async () => {
    window.localStorage.setItem('comfenalco.inicio.vista', 'mapa2d')
    render(<InicioHome onNavigate={() => {}} />)
    expect(await screen.findByTestId('mapa-2d-cable-tag-mercadeo')).toHaveTextContent('4 →')
    expect(screen.getByTestId('mapa-2d-cable-tag-cotizaciones')).toHaveTextContent('3 ↔')
    expect(screen.getByTestId('mapa-2d-cable-tag-grupo')).toHaveTextContent('8 despachados ↓')
    expect(screen.getByTestId('mapa-2d-cable-tag-empresas')).toHaveTextContent('! 1 sin recreador')
    expect(screen.getByTestId('mapa-2d-cable-empresas')).toHaveAttribute('data-alerta', '1')
    expect(screen.getByTestId('mapa-2d-estacion-empresas')).toHaveClass('alerta')
  })

  it('el recreador conserva el Inicio clásico sin switch', async () => {
    authState.user = { is_admin: false, is_recreador: true, cargo: 'Recreador' }
    render(<InicioHome onNavigate={() => {}} />)
    await waitFor(() => {
      expect(screen.getByTestId('home-dashboard')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('inicio-switch-vista')).not.toBeInTheDocument()
    expect(screen.queryByTestId('mapa-operativo-2d')).not.toBeInTheDocument()
  })
})
