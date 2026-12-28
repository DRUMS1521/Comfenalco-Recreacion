import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../contexts/AuthContext'
import { writeAuth } from '../services/authStorage'
import SolicitudesAdminView from './SolicitudesAdminView'
import api from '../services/api'

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(() => Promise.resolve({ data: [] })),
    post: vi.fn(),
  },
}))

function mockMatchMedia() {
  window.matchMedia = vi.fn((query) => ({
    matches:
      query.includes('prefers-reduced-motion')
      || query.includes('pointer: coarse'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

const noop = () => {}

function propsBase(overrides = {}) {
  return {
    user: {
      username: 'adriana.barbosa',
      full_name: 'Adriana Barbosa',
      is_admin: true,
      is_super_admin: true,
    },
    resumen: {
      pendientes: 3,
      programadas: 2,
      por_corregir: 1,
      finalizadas_semana: 4,
      finalizadas_total: 8,
      reprogramaciones_por_aprobar: 0,
      total: 14,
      administrativas: 0,
    },
    pagina: { items: [], total: 0, page: 1, page_size: 20, total_pages: 0 },
    loading: false,
    cargandoPagina: false,
    errorCarga: null,
    search: '',
    setSearch: noop,
    fechaDesde: '',
    setFechaDesde: noop,
    fechaHasta: '',
    setFechaHasta: noop,
    filtroEstado: 'todas',
    aplicarEstado: noop,
    sortDir: 'asc',
    setSortDir: noop,
    tipoSolicitud: 'todas',
    onCambiarTipo: noop,
    incluirAdmin: false,
    setIncluirAdmin: noop,
    hayFiltrosActivos: false,
    limpiarFiltros: noop,
    page: 1,
    pageSize: 20,
    setPageSize: noop,
    irAPagina: noop,
    eventosHoy: [],
    dismissedHoy: true,
    onDismissHoy: noop,
    onVerAgendaHoy: noop,
    onRefresh: noop,
    onNuevaSolicitud: noop,
    puedeCrearSolicitud: true,
    onVerDetalle: noop,
    onCambiarEstado: noop,
    onReprogramar: noop,
    onRevisarReprog: noop,
    onRechazarReprog: noop,
    listaRef: { current: null },
    ...overrides,
  }
}

function renderSolicitudes(overrides = {}) {
  writeAuth({
    username: 'adriana.barbosa',
    full_name: 'Adriana Barbosa',
    is_admin: true,
    is_super_admin: true,
    access_token: 'test-token',
  })
  return render(
    <AuthProvider>
      <SolicitudesAdminView {...propsBase(overrides)} />
    </AuthProvider>,
  )
}

describe('SolicitudesAdminView', () => {
  beforeEach(() => {
    mockMatchMedia()
    localStorage.clear()
    sessionStorage.clear()
  })

  it('renderiza el título y las tarjetas KPI sin lanzar errores', async () => {
    expect(() => renderSolicitudes()).not.toThrow()

    expect(screen.getByTestId('solicitudes-panel')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Solicitudes' })).toBeTruthy()
    expect(screen.getByTestId('solicitudes-kpis')).toBeTruthy()
    expect(screen.getByTestId('kpi-pendiente')).toHaveTextContent('3')
    expect(screen.getByTestId('kpi-pendiente')).toHaveTextContent('Pendientes')
    expect(screen.getByTestId('kpi-programado')).toHaveTextContent('2')
    expect(screen.getByTestId('kpi-programado')).toHaveTextContent('Programadas')
    expect(screen.getByTestId('kpi-por-corregir')).toHaveTextContent('1')
    expect(screen.getByTestId('kpi-por-corregir')).toHaveTextContent('Por Corregir')
    expect(screen.getByTestId('kpi-finalizado')).toHaveTextContent('4')

    await waitFor(() => {
      expect(screen.getByTestId('executive-header-greeting')).toHaveTextContent(/Adriana/)
    })
  })
})
