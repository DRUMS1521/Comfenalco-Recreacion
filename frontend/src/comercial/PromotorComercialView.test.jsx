import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../contexts/AuthContext'
import { writeAuth } from '../services/authStorage'
import api from '../services/api'
import PromotorComercialView from './PromotorComercialView'

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

vi.mock('./CalendarioComercial', () => ({
  default: () => <div data-testid="calendario-mock" />,
}))

const base = {
  tipo_cliente: 'empresarial',
  hora_inicio: '18:00',
  hora_fin: '20:00',
  ciudad: 'Ibagué',
  direccion: 'Calle 10 # 3-20',
  cantidad_recreadores: 2,
  cantidad_personas: 40,
}

const solicitudValidacion = {
  ...base,
  id: 41,
  empresa: 'Banco Agrario',
  estado: 'en validacion comercial',
  tipo_servicio: 'Dance Ball Fit',
  fecha_evento: '2026-12-22',
}

const solicitudPendiente = {
  ...base,
  id: 52,
  empresa: 'Alkosto Ibagué',
  estado: 'pendiente',
  tipo_servicio: 'Pausa Activa',
  fecha_evento: '2026-12-18',
}

const solicitudProgramada = {
  ...base,
  id: 63,
  empresa: 'Coomeva',
  estado: 'programado',
  tipo_servicio: 'Rumba Dorada',
  fecha_evento: '2026-12-16',
  recreadores_asignados: [{ id: 9, full_name: 'Gabriel Vaquiro' }],
}

const solicitudCorregir = {
  ...base,
  id: 74,
  empresa: 'Postobón',
  estado: 'por corregir',
  tipo_servicio: 'Cardio Rumba',
  fecha_evento: '2026-12-20',
  motivo_devolucion: 'Falta la dirección exacta del evento.',
}

const solicitudCancelada = {
  ...base,
  id: 85,
  empresa: 'SENA Regional Tolima',
  estado: 'cancelado',
  tipo_servicio: 'Rumba Kids',
  fecha_evento: '2026-12-12',
  motivo_cancelacion: 'La empresa aplazó la actividad.',
}

const solicitudFinalizada = {
  ...base,
  id: 96,
  empresa: 'Alpina S.A.',
  estado: 'finalizado',
  tipo_servicio: 'Recreación Corporativa',
  fecha_evento: '2026-12-08',
  recreadores_asignados: [{ id: 9, full_name: 'Gabriel Vaquiro' }],
}

const listaDemo = [
  solicitudValidacion,
  solicitudPendiente,
  solicitudProgramada,
  solicitudCorregir,
  solicitudCancelada,
  solicitudFinalizada,
]

function mockCarga(lista = listaDemo) {
  api.get.mockImplementation((url) => {
    if (url === '/comercial/catalogos') {
      return Promise.resolve({
        data: {
          mi_gestor: { nombre: 'Andrés Morales' },
          tipos: ['Dance Ball Fit', 'Pausa Activa', 'Rumba Dorada', 'Cardio Rumba', 'Rumba Kids', 'Recreación Corporativa'],
        },
      })
    }
    if (url === '/comercial/solicitudes') return Promise.resolve({ data: lista })
    if (String(url).includes('/historial')) {
      return Promise.resolve({
        data: {
          historial: [
            { id: 1, accion: 'creada', accion_etiqueta: 'Solicitud creada', created_at: '2026-12-01T10:00:00-05:00', usuario_nombre: 'Laura Gómez', usuario_rol: 'Promotor Comercial' },
          ],
        },
      })
    }
    if (String(url).startsWith('/solicitudes/')) {
      const id = Number(String(url).split('/').pop())
      const found = lista.find((s) => s.id === id)
      return Promise.resolve({ data: found || lista[0] })
    }
    return Promise.resolve({ data: {} })
  })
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

async function renderVista() {
  writeAuth({
    username: 'promotor.ibague.3',
    full_name: 'Natalia Quintero',
    is_promotor: true,
    cargo: 'Promotor Comercial',
    access_token: 'test-token',
  })
  render(
    <AuthProvider>
      <PromotorComercialView tab="inicio" />
    </AuthProvider>,
  )
  await waitFor(() => {
    expect(screen.getByTestId('promotor-lista')).toBeTruthy()
  })
}

describe('PromotorComercialView — Solicitudes', () => {
  beforeEach(() => {
    mockMatchMedia()
    localStorage.clear()
    sessionStorage.clear()
    api.get.mockReset()
    api.post.mockReset()
    mockCarga()
  })

  it('muestra el título Solicitudes y no usa Mi gestión comercial', async () => {
    await renderVista()
    expect(screen.getByRole('heading', { name: 'Solicitudes' })).toBeTruthy()
    expect(screen.queryByText(/Mi gestión comercial/i)).toBeNull()
    expect(screen.queryByText(/Mi gestión/i)).toBeNull()
    expect(screen.getByText('Tu Gestor asignado: Andrés Morales')).toBeTruthy()
    expect(screen.queryByText(/mix por tipo/i)).toBeNull()
    expect(screen.queryByTestId('calendario-mock')).toBeNull()
  })

  it('muestra las 4 tarjetas KPI Gradiente Vivo y filtra al hacer clic', async () => {
    const user = userEvent.setup()
    await renderVista()
    const kpis = screen.getByTestId('promotor-kpis')
    expect(within(kpis).getByText('En validación')).toBeTruthy()
    expect(within(kpis).getByText('Por corregir')).toBeTruthy()
    expect(within(kpis).getByText('Programadas')).toBeTruthy()
    expect(within(kpis).getByText('Finalizadas')).toBeTruthy()
    expect(screen.getByTestId('promotor-kpi-en_validacion').getAttribute('style')).toMatch(/245,\s*158,\s*11|#F59E0B/i)
    expect(screen.getByTestId('promotor-kpi-por_corregir').getAttribute('style')).toMatch(/244,\s*63,\s*94|#F43F5E/i)
    expect(screen.getByTestId('promotor-kpi-programadas').getAttribute('style')).toMatch(/59,\s*130,\s*246|#3B82F6/i)
    expect(screen.getByTestId('promotor-kpi-finalizadas').getAttribute('style')).toMatch(/16,\s*185,\s*129|#10B981/i)

    await user.click(screen.getByTestId('promotor-kpi-programadas'))
    expect(screen.getByTestId('promotor-kpi-programadas')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('promotor-fila-63')).toBeTruthy()
    expect(screen.queryByTestId('promotor-fila-41')).toBeNull()

    await user.click(screen.getByTestId('promotor-kpi-programadas'))
    expect(screen.getByTestId('promotor-kpi-programadas')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByTestId('promotor-fila-41')).toBeTruthy()
  })

  it('muestra los chips Por programar y Canceladas', async () => {
    const user = userEvent.setup()
    await renderVista()
    expect(screen.getByTestId('promotor-chip-todas')).toHaveTextContent('Todas (6)')
    expect(screen.getByTestId('promotor-chip-por_programar')).toHaveTextContent('Por programar (1)')
    expect(screen.getByTestId('promotor-chip-canceladas')).toHaveTextContent('Canceladas (1)')

    await user.click(screen.getByTestId('promotor-chip-por_programar'))
    expect(screen.getByTestId('promotor-fila-52')).toBeTruthy()
    expect(screen.queryByTestId('promotor-fila-41')).toBeNull()

    await user.click(screen.getByTestId('promotor-chip-canceladas'))
    expect(screen.getByTestId('promotor-fila-85')).toBeTruthy()
    expect(screen.queryByTestId('promotor-fila-52')).toBeNull()
  })

  it('clic en la fila completa abre el detalle', async () => {
    const user = userEvent.setup()
    await renderVista()
    const fila = screen.getByTestId('promotor-fila-41')
    await user.click(within(fila).getByText('Banco Agrario'))
    expect(await screen.findByTestId('solicitud-detail-modal')).toBeTruthy()
  })

  it('clic en la tarjeta móvil abre el detalle', async () => {
    const user = userEvent.setup()
    await renderVista()
    const tarjeta = screen.getByTestId('promotor-fila-movil-41')
    await user.click(within(tarjeta).getByText('Dance Ball Fit'))
    expect(await screen.findByTestId('solicitud-detail-modal')).toBeTruthy()
  })

  it('Corregir y reenviar no abre el detalle', async () => {
    const user = userEvent.setup()
    await renderVista()
    const fila = screen.getByTestId('promotor-fila-74')
    await user.click(within(fila).getByRole('button', { name: 'Corregir y reenviar' }))
    expect(screen.queryByTestId('solicitud-detail-modal')).toBeNull()
  })
})
