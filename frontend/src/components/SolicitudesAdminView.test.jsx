import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
      canceladas: 5,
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
    expect(screen.getByTestId('solicitudes-kpis').querySelectorAll('button')).toHaveLength(4)
    expect(screen.getByTestId('chip-canceladas')).toHaveTextContent('Canceladas (5)')

    await waitFor(() => {
      expect(screen.getByTestId('executive-header-greeting')).toHaveTextContent(/Adriana/)
    })
  })

  it('clic en la fila abre Ver detalle y Aprobar no se dispara desde la fila', async () => {
    const user = userEvent.setup()
    const onVerDetalle = vi.fn()
    const onCambiarEstado = vi.fn()
    renderSolicitudes({
      onVerDetalle,
      onCambiarEstado,
      pagina: {
        items: [{
          id: 12,
          empresa: 'Banco Agrario',
          tipo_servicio: 'Dance Ball Fit',
          fecha_evento: '2026-12-22',
          hora_inicio: '18:00',
          hora_fin: '20:00',
          ciudad: 'Ibagué',
          estado: 'pendiente',
          cantidad_recreadores: 2,
          recreadores: [],
        }],
        total: 1,
        page: 1,
        page_size: 20,
        total_pages: 1,
      },
    })
    const fila = await screen.findByTestId('solicitud-fila-12')
    await user.click(within(fila).getByText('Ibagué'))
    expect(onVerDetalle).toHaveBeenCalledTimes(1)
    expect(onCambiarEstado).not.toHaveBeenCalled()
    await user.click(within(fila).getByRole('button', { name: 'Aprobar' }))
    expect(onCambiarEstado).toHaveBeenCalledTimes(1)
    expect(onVerDetalle).toHaveBeenCalledTimes(1)
  })

  it('muestra el badge de enlace externo en la bandeja', async () => {
    renderSolicitudes({
      pagina: {
        items: [{
          id: 44,
          empresa: 'Talento Humano',
          tipo_servicio: 'Fiesta Infantil',
          fecha_evento: '2026-12-22',
          hora_inicio: '09:00',
          hora_fin: '11:00',
          ciudad: 'Ibagué',
          estado: 'pendiente',
          cantidad_recreadores: 1,
          origen_publico: true,
          solicitante_externo_area: 'Talento Humano',
          solicitante_externo_nombre: 'Laura Méndez',
        }],
        total: 1,
        page: 1,
        page_size: 20,
        total_pages: 1,
      },
    })
    const badges = await screen.findAllByTestId('badge-enlace-externo')
    expect(badges[0]).toHaveTextContent('Enlace externo · Talento Humano')
    expect(screen.getByTestId('btn-enlaces-temporales')).toBeTruthy()
    expect(screen.getByRole('button', { name: /actualizar/i })).toBeTruthy()
  })

  it('el encabezado muestra Actualizar compacto, Enlaces temporales y Nueva Solicitud', async () => {
    const user = userEvent.setup()
    const onRefresh = vi.fn()
    const onNuevaSolicitud = vi.fn()
    renderSolicitudes({ onRefresh, onNuevaSolicitud })

    const actualizar = screen.getByRole('button', { name: /actualizar/i })
    expect(actualizar).toHaveAttribute('aria-label', 'Actualizar')
    expect(actualizar).toHaveAttribute('title', 'Actualizar')
    expect(actualizar).not.toHaveTextContent('Actualizar')
    expect(actualizar.className).toMatch(/bg-\[#D97706\]/)
    expect(actualizar.className).toMatch(/h-9/)
    expect(actualizar.className).toMatch(/w-9/)

    const enlaces = screen.getByTestId('btn-enlaces-temporales')
    expect(enlaces).toHaveTextContent('Enlaces temporales')
    expect(enlaces.className).toMatch(/bg-\[#2563EB\]/)
    expect(enlaces.className).toMatch(/h-9/)
    expect(enlaces.className).not.toMatch(/uppercase/)

    const nueva = screen.getByTestId('btn-nueva-solicitud')
    expect(nueva).toHaveTextContent('+ Nueva Solicitud')
    expect(nueva.className).toMatch(/bg-\[#16A34A\]/)
    expect(nueva.className).toMatch(/hover:bg-\[#15803D\]/)
    expect(nueva.className).toMatch(/h-9/)

    await user.click(actualizar)
    expect(onRefresh).toHaveBeenCalledTimes(1)
    await user.click(nueva)
    expect(onNuevaSolicitud).toHaveBeenCalledTimes(1)
  })

  it('el botón Actualizar gira mientras se recargan las solicitudes', () => {
    renderSolicitudes({ loading: true })
    const actualizar = screen.getByRole('button', { name: /actualizar/i })
    expect(actualizar).toHaveAttribute('aria-busy', 'true')
    expect(actualizar.querySelector('.animate-spin')).toBeTruthy()
  })

  it('el chip Canceladas activa el filtro cancelado y lo desactiva al segundo clic', async () => {
    const user = userEvent.setup()
    const aplicarEstado = vi.fn()
    renderSolicitudes({ aplicarEstado, filtroEstado: 'pendiente' })
    await user.click(screen.getByTestId('chip-canceladas'))
    expect(aplicarEstado).toHaveBeenCalledWith('cancelado')
  })

  it('el chip Canceladas activo vuelve al filtro por defecto', async () => {
    const user = userEvent.setup()
    const aplicarEstado = vi.fn()
    renderSolicitudes({ aplicarEstado, filtroEstado: 'cancelado', tipoSolicitud: 'todas' })
    expect(screen.getByTestId('chip-canceladas')).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByTestId('chip-canceladas'))
    expect(aplicarEstado).toHaveBeenCalledWith('pendiente')
  })

  it('fija la alerta urgente y muestra el badge ámbar de faltantes 2/3', async () => {
    renderSolicitudes({
      resumen: {
        pendientes: 1,
        programadas: 1,
        por_corregir: 0,
        finalizadas_semana: 0,
        finalizadas_total: 0,
        reprogramaciones_por_aprobar: 0,
        canceladas: 0,
        total: 2,
        administrativas: 0,
        alertas_sin_recreador: 1,
      },
      onToggleAlertaSinRecreador: noop,
      pagina: {
        items: [
          {
            id: 71,
            empresa: 'Evento urgente',
            tipo_servicio: 'Rumba Dorada',
            fecha_evento: '2027-01-21',
            hora_inicio: '09:00',
            hora_fin: '11:00',
            ciudad: 'Ibagué',
            estado: 'pendiente',
            cantidad_recreadores: 1,
            recreadores_asignados: [],
            alerta_sin_recreador: true,
            alerta_sin_recreador_motivo: 'Incapacidad',
          },
          {
            id: 72,
            empresa: 'Evento incompleto',
            tipo_servicio: 'Dance Ball Fit',
            fecha_evento: '2027-01-22',
            hora_inicio: '14:00',
            hora_fin: '16:00',
            ciudad: 'Ibagué',
            estado: 'programado',
            cantidad_recreadores: 3,
            recreadores_asignados: [{ id: 1 }, { id: 2 }],
            alerta_sin_recreador: false,
          },
        ],
        total: 2,
        page: 1,
        page_size: 20,
        total_pages: 1,
      },
    })
    expect(await screen.findByTestId('chip-alertas-sin-recreador')).toHaveTextContent('Alertas sin recreador (1)')
    const urgente = await screen.findByTestId('solicitud-fila-71')
    expect(urgente.className).toContain('solicitud-fila--alerta-urgente')
    expect(urgente).toHaveTextContent('Sin recreador · Urgente')
    const incompleto = screen.getByTestId('solicitud-fila-72')
    expect(incompleto).toHaveTextContent('Falta 1 recreador (2/3)')
  })

  it('el solicitante de área ve Solicitudes, 4 KPI y filtro Canceladas', async () => {
    const user = userEvent.setup()
    const aplicarEstado = vi.fn()
    renderSolicitudes({
      modoSolicitante: true,
      aplicarEstado,
      filtroEstado: 'pendiente',
      user: { username: 'deportes', full_name: 'Coord Deportes', cargo: 'Coordinador de Deportes' },
    })
    expect(screen.getByRole('heading', { name: 'Solicitudes' })).toBeTruthy()
    expect(screen.getByTestId('solicitudes-kpis').querySelectorAll('button')).toHaveLength(4)
    expect(screen.getByTestId('kpi-pendiente').getAttribute('style') || '').toMatch(/245,\s*158,\s*11|#F59E0B/i)
    expect(screen.getByTestId('chip-canceladas')).toHaveTextContent('Canceladas (5)')
    await user.click(screen.getByTestId('chip-canceladas'))
    expect(aplicarEstado).toHaveBeenCalledWith('cancelado')
    await user.click(screen.getByTestId('btn-filtros-busqueda'))
    expect(screen.getByRole('option', { name: 'Cancelada' })).toBeTruthy()
    expect(screen.queryByRole('tab', { name: /Por programar/ })).toBeNull()
  })

  it('Secretaría ve las etiquetas Deportes y Entre áreas en la solicitud', async () => {
    renderSolicitudes({
      pagina: {
        items: [{
          id: 88,
          empresa: 'Comfenalco · Entre áreas (Deportes) · Parque Deportivo',
          tipo_servicio: 'Rumba Kids',
          fecha_evento: '2026-12-22',
          hora_inicio: '08:00',
          hora_fin: '10:00',
          ciudad: 'Ibagué',
          direccion: 'Parque Deportivo',
          estado: 'pendiente',
          cantidad_recreadores: 2,
          area_solicitante: 'Deportes',
          es_entre_areas: true,
          recreadores: [],
        }],
        total: 1,
        page: 1,
        page_size: 20,
        total_pages: 1,
      },
    })
    expect(await screen.findByTestId('solicitud-fila-88')).toHaveTextContent('Deportes')
    expect(screen.getByTestId('solicitud-fila-88')).toHaveTextContent('Entre áreas')
    expect(screen.getAllByTestId('badge-deportes').length).toBeGreaterThan(0)
    expect(screen.getAllByTestId('badge-entre-areas').length).toBeGreaterThan(0)
  })
})
