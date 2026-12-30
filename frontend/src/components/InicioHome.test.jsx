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
      items: [{ solicitud_id: 11, empresa: 'Alpina S.A.', hora_inicio: '09:00', hora_fin: '12:00', badge: 'en_curso' }],
    },
    empresas: {
      vacio: false,
      destino: { tab: 'calendario' },
      items: [{ solicitud_id: 11, empresa: 'Alpina S.A.', hora_inicio: '09:00', hora_fin: '12:00', badge: 'en_curso' }],
    },
    municipios: {
      vacio: false,
      destino: { tab: 'calendario' },
      items: [{ ciudad: 'Espinal', tipo: 'municipio', count: 2 }],
    },
    destinos_turisticos: {
      vacio: false,
      destino: { tab: 'calendario' },
      items: [{ ciudad: 'Prado', tipo: 'turismo', count: 1 }],
    },
    cotizaciones: { pendientes: 3, aprobadas_recientes: 6, destino: { tab: 'cotizaciones' } },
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

describe('InicioHome · Mapa 2D', () => {
  beforeEach(() => {
    window.localStorage.clear()
    authState.user = { is_admin: true, is_super_admin: true, cargo: 'Jefe de Recreación' }
    apiGet.mockReset()
    apiGet.mockImplementation((url) => {
      if (url === '/dashboard/mapa-2d') return Promise.resolve({ data: MAPA })
      if (url === '/dashboard/home') return Promise.resolve({ data: HOME })
      return Promise.reject(new Error(`ruta no mockeada: ${url}`))
    })
  })

  it('muestra el switch Mapa 2D | Vista Clásica para Secretaría y Jefes', async () => {
    render(<InicioHome onNavigate={() => {}} />)
    expect(await screen.findByTestId('inicio-switch-vista')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mapa 2D' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vista Clásica' })).toBeInTheDocument()
    expect(await screen.findByTestId('mapa-operativo-2d')).toBeInTheDocument()
    expect(screen.getByText('Mapa Operativo 2D — Comfenalco')).toBeInTheDocument()
    expect(screen.getByTestId('mapa-2d-estacion-grupo-recreadores')).toHaveTextContent('Grupo Recreadores')
    expect(screen.getByTestId('mapa-2d-estacion-empresas')).toHaveTextContent('Empresas')
    expect(screen.getByTestId('mapa-2d-estacion-municipios')).toHaveTextContent('Municipios')
    expect(screen.getByTestId('mapa-2d-estacion-turismo')).toHaveTextContent('Destinos Turísticos')
    expect(screen.getByTestId('mapa-2d-estacion-torre')).toHaveTextContent('Torre de Control · Secretaría')
  })

  it('navega al hacer clic en una estación', async () => {
    const onNavigate = vi.fn()
    const user = userEvent.setup()
    render(<InicioHome onNavigate={onNavigate} />)
    await screen.findByTestId('mapa-2d-estacion-torre')
    await user.click(screen.getByTestId('mapa-2d-estacion-torre'))
    expect(onNavigate).toHaveBeenCalledWith({ tab: 'lista', estado: 'pendiente' })
    await user.click(screen.getByTestId('mapa-2d-estacion-cotizaciones'))
    expect(onNavigate).toHaveBeenCalledWith({ tab: 'cotizaciones' })
    await user.click(screen.getByTestId('mapa-2d-estacion-grupo-recreadores'))
    expect(onNavigate).toHaveBeenCalledWith({ tab: 'calendario' })
    await user.click(screen.getByTestId('mapa-2d-estacion-turismo'))
    expect(onNavigate).toHaveBeenCalledWith({ tab: 'calendario' })
  })

  it('cambia a Vista Clásica y guarda la preferencia', async () => {
    const user = userEvent.setup()
    render(<InicioHome onNavigate={() => {}} />)
    await screen.findByTestId('mapa-operativo-2d')
    await user.click(screen.getByRole('button', { name: 'Vista Clásica' }))
    expect(await screen.findByTestId('home-dashboard')).toBeInTheDocument()
    expect(window.localStorage.getItem('comfenalco.inicio.vista')).toBe('clasica')
  })

  it('muestra el ticker de flujos y los pulsos direccionales', async () => {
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
