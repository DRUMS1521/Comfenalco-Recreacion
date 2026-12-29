import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../contexts/AuthContext'
import { writeAuth } from '../services/authStorage'
import InicioAdmin from './InicioAdmin'
import api from '../services/api'
import { claveVistaDashboard } from '../dashboard3d/vistaPreferencia'

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
  },
}))

vi.mock('../dashboard3d/webgl', () => ({
  detectarWebGL: vi.fn(() => true),
  acotarPixelRatio: () => 1,
}))

vi.mock('../dashboard3d/createIslandScene', () => ({
  createIslandScene: vi.fn(() => ({
    dispose: vi.fn(),
    setData: vi.fn(),
    pulseSobre: vi.fn(),
    resize: vi.fn(),
  })),
}))

vi.mock('./HomeDashboard', () => ({
  default: () => <div data-testid="home-dashboard">Vista clásica mock</div>,
}))

const PAYLOAD_3D = {
  updated_at: '2026-12-29T13:00:00-05:00',
  window: 'hoy',
  por_programar: 3,
  por_corregir: 1,
  reprogramaciones_pendientes: 2,
  alertas_urgentes: 1,
  recreadores_activos_total: 16,
  sedes_destacadas: [
    {
      solicitud_id: 41,
      empresa: 'Alpina S.A.',
      ciudad: 'Ibagué',
      actividad: 'Cardio Rumba',
      estado: 'programado',
      hora_inicio: '09:00',
      hora_fin: '12:00',
      fecha: '2026-12-29',
      recreadores_asignados: 2,
      recreadores_solicitados: 2,
      alerta_sin_recreador: false,
      faltante_parcial: false,
      en_curso: true,
    },
  ],
  sedes_restantes_count: 2,
  rutas_activas: [],
  pendientes_por_modulo: {
    solicitudes: {
      pendientes: 3,
      items: [{ solicitud_id: 41, empresa: 'Alpina S.A.', actividad: 'Cardio Rumba' }],
    },
    calendario: { pendientes: 1, items: [] },
    empresas: { pendientes: 1, items: [] },
    cotizaciones: { pendientes: 0, items: [] },
    horas_extras: { pendientes: 1, items: [] },
    estadisticas: { pendientes: 0, items: [] },
  },
  flujo_retorno: true,
}

const ADMIN = {
  id: 9,
  username: 'jennifer',
  full_name: 'Jennifer',
  is_admin: true,
  is_super_admin: false,
  access_token: 'tok',
}

function mockMatchMedia() {
  window.matchMedia = vi.fn((query) => ({
    matches: query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

function renderInicio(onNavigate = vi.fn()) {
  writeAuth(ADMIN)
  return render(
    <AuthProvider>
      <InicioAdmin onNavigate={onNavigate} />
    </AuthProvider>,
  )
}

describe('InicioAdmin Dashboard 3D', () => {
  beforeEach(async () => {
    mockMatchMedia()
    localStorage.clear()
    sessionStorage.clear()
    api.get.mockImplementation((url) => {
      if (url === '/dashboard/3d') return Promise.resolve({ data: PAYLOAD_3D })
      if (url === '/dashboard/home') {
        return Promise.resolve({
          data: {
            usuario: {},
            kpis: [],
            timeline: { items: [] },
            bandeja: { items: [] },
            cumplimiento: { porcentaje: 0, metricas: [] },
          },
        })
      }
      return Promise.resolve({ data: {} })
    })
    const webgl = await import('../dashboard3d/webgl')
    webgl.detectarWebGL.mockReturnValue(true)
  })

  it('alterna Vista 3D y Vista Clásica y persiste por usuario/rol', async () => {
    const user = userEvent.setup()
    renderInicio()
    await waitFor(() => {
      expect(screen.getByTestId('dashboard-3d')).toBeTruthy()
    })
    await user.click(screen.getByRole('button', { name: 'Vista Clásica' }))
    expect(screen.getByTestId('home-dashboard')).toBeTruthy()
    expect(localStorage.getItem(claveVistaDashboard(ADMIN))).toBe('clasica')
    await user.click(screen.getByRole('button', { name: 'Vista 3D' }))
    await waitFor(() => {
      expect(screen.getByTestId('dashboard-3d')).toBeTruthy()
    })
    expect(localStorage.getItem(claveVistaDashboard(ADMIN))).toBe('3d')
  })

  it('cambia la ventana temporal y vuelve a pedir el endpoint', async () => {
    const user = userEvent.setup()
    renderInicio()
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/dashboard/3d', { params: { window: 'hoy' } })
    })
    await user.click(screen.getByRole('button', { name: 'Ahora' }))
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/dashboard/3d', { params: { window: 'ahora' } })
    })
    await user.click(screen.getByRole('button', { name: 'Próx. 7 días' }))
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/dashboard/3d', { params: { window: '7dias' } })
    })
  })

  it('cae a Vista Clásica cuando no hay WebGL', async () => {
    const webgl = await import('../dashboard3d/webgl')
    webgl.detectarWebGL.mockReturnValue(false)
    renderInicio()
    await waitFor(() => {
      expect(screen.getByTestId('home-dashboard')).toBeTruthy()
    })
    expect(screen.queryByTestId('dashboard-3d')).toBeNull()
  })

  it('abre el panel del nodo y salta al módulo y al #ID', async () => {
    const user = userEvent.setup()
    const onNavigate = vi.fn()
    renderInicio(onNavigate)
    await waitFor(() => {
      expect(screen.getByTestId('dashboard-3d')).toBeTruthy()
    })
    expect(screen.getByRole('button', { name: '6. Cotizaciones' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Tótem Calendario|Tótem Estadísticas|7\.|8\./ })).toBeNull()
    await user.click(screen.getByRole('button', { name: /2\. Torre de Control Comfenalco/ }))
    expect(screen.getByTestId('dashboard-3d-panel')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /Alpina S\.A\./ }))
    expect(onNavigate).toHaveBeenCalledWith({ tab: 'lista', solicitud: 41 })
    await user.click(screen.getByTestId('dashboard-3d-abrir-modulo'))
    expect(onNavigate).toHaveBeenCalledWith({ tab: 'lista', estado: 'pendiente' })
  })
})
