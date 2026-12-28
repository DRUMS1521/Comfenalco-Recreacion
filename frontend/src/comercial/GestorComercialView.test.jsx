import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../contexts/AuthContext'
import { writeAuth } from '../services/authStorage'
import api from '../services/api'
import GestorComercialView from './GestorComercialView'

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

vi.mock('./CalendarioComercial', () => ({
  default: () => <div data-testid="calendario-mock" />,
}))

const solicitudValidacion = {
  id: 41,
  empresa: 'Banco Agrario',
  tipo_cliente: 'empresarial',
  estado: 'en validacion comercial',
  tipo_servicio: 'Dance Ball Fit',
  fecha_evento: '2026-12-22',
  hora_inicio: '18:00',
  hora_fin: '20:00',
  ciudad: 'Ibagué',
  direccion: 'Calle 10 # 3-20',
  cantidad_recreadores: 2,
  cantidad_personas: 40,
  tipo_publico: 'Adultos',
  contacto: 'Ana Pérez',
  telefono_email: '3001234567',
  promotor_nombre: 'Laura Gómez',
  user_id: 3,
}

const solicitudPendiente = {
  ...solicitudValidacion,
  id: 88,
  empresa: 'Alkosto Ibagué',
  estado: 'pendiente',
  tipo_servicio: 'Pausa Activa',
}

const solicitudCancelada = {
  ...solicitudValidacion,
  id: 99,
  empresa: 'Coomeva',
  estado: 'cancelado',
  tipo_servicio: 'Rumba Dorada',
  motivo_cancelacion: 'La empresa canceló el evento',
}

const solicitudReprog = {
  ...solicitudValidacion,
  id: 77,
  empresa: 'SENA Regional Tolima',
  estado: 'en reprogramacion comercial',
  tipo_servicio: 'Pausa Activa',
  motivo_reprogramacion: 'La empresa pidió mover la actividad a otro día.',
  reprogramaciones: [{
    id: 9,
    solicitud_id: 77,
    version: 1,
    fecha_evento_anterior: '2026-12-18',
    hora_inicio_anterior: '10:00',
    hora_fin_anterior: '12:00',
    tipo_servicio_anterior: 'Rumba Kids',
    fecha_evento_nueva: '2026-12-30',
    hora_inicio_nueva: '09:00',
    hora_fin_nueva: '11:00',
    tipo_servicio_nueva: 'Pausa Activa',
    motivo: 'La empresa pidió mover la actividad a otro día.',
  }],
}

function mockCarga({ cola, lista } = {}) {
  const colaData = cola || {
    en_validacion: [solicitudValidacion],
    reprogramaciones: [solicitudReprog],
    devueltas_recreacion: [],
    en_correccion: [],
    por_programar: [solicitudPendiente],
    canceladas: [solicitudCancelada],
    conteos: { por_programar: 1, canceladas: 1 },
  }
  api.get.mockImplementation((url) => {
    if (url === '/comercial/catalogos') {
      return Promise.resolve({
        data: {
          gestor_actual: { nombre: 'Carolina Vargas', promotores: [{ id: 3, nombre: 'Laura Gómez' }] },
          promotores: [{ id: 3, nombre: 'Laura Gómez' }],
          empresas: [{ id: 1, nombre: 'Banco Agrario', nit: '860.003.020-1' }],
        },
      })
    }
    if (url === '/comercial/dashboard') {
      return Promise.resolve({ data: { kpis: { por_validar: 1, reprogramaciones_por_validar: 1, por_programar: 1, canceladas: 1 } } })
    }
    if (url === '/comercial/cola') return Promise.resolve({ data: colaData })
    if (url === '/comercial/solicitudes') return Promise.resolve({ data: lista || [solicitudValidacion, solicitudReprog, solicitudPendiente, solicitudCancelada] })
    if (String(url).startsWith('/solicitudes/')) {
      const id = Number(String(url).split('/').pop())
      const found = [solicitudValidacion, solicitudReprog, solicitudPendiente, solicitudCancelada].find((s) => s.id === id)
      return Promise.resolve({ data: found || solicitudValidacion })
    }
    if (String(url).startsWith('/lotes/')) {
      return Promise.resolve({
        data: {
          id: 9,
          codigo: 'LM-009',
          empresa: 'Lote Andino',
          fechas: [
            { id: 101, fecha_evento: '2026-12-22', hora_inicio: '18:00', hora_fin: '20:00', estado: 'en validacion comercial' },
            { id: 102, fecha_evento: '2026-12-23', hora_inicio: '18:00', hora_fin: '20:00', estado: 'en validacion comercial' },
          ],
        },
      })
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
    username: 'carolina.vargas',
    full_name: 'Carolina Vargas',
    is_gestor: true,
    cargo: 'Gestor Comercial',
    access_token: 'test-token',
  })
  render(
    <AuthProvider>
      <GestorComercialView tab="validacion" />
    </AuthProvider>,
  )
  await waitFor(() => {
    expect(screen.getByTestId('gestor-lista')).toBeTruthy()
  })
}

describe('GestorComercialView — revisión en 2 pasos', () => {
  beforeEach(() => {
    mockMatchMedia()
    localStorage.clear()
    sessionStorage.clear()
    api.get.mockReset()
    api.post.mockReset()
    api.post.mockResolvedValue({ data: {} })
    mockCarga()
  })

  it('Revisar abre el modal y no llama al API de aprobación', async () => {
    const user = userEvent.setup()
    await renderVista()
    const fila = screen.getByTestId('gestor-fila-41')
    expect(within(fila).queryByRole('button', { name: 'Aprobar' })).toBeNull()
    await user.click(within(fila).getByRole('button', { name: 'Revisar' }))
    expect(await screen.findByTestId('revisar-solicitud-modal')).toBeTruthy()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('Aprobar solicitud pasa al paso 2 sin POST y Volver regresa al paso 1', async () => {
    const user = userEvent.setup()
    await renderVista()
    await user.click(within(screen.getByTestId('gestor-fila-41')).getByRole('button', { name: 'Revisar' }))
    await user.click(await screen.findByTestId('revisar-aprobar'))
    expect(screen.getByText('¿Confirmas aprobar esta solicitud y enviarla a Recreación?')).toBeTruthy()
    expect(api.post).not.toHaveBeenCalled()
    await user.click(screen.getByTestId('revisar-volver'))
    expect(screen.getByTestId('revisar-pie-paso1')).toBeTruthy()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('solo Sí, confirmar aprobación dispara el POST de validación', async () => {
    const user = userEvent.setup()
    await renderVista()
    await user.click(within(screen.getByTestId('gestor-fila-41')).getByRole('button', { name: 'Revisar' }))
    await user.click(await screen.findByTestId('revisar-aprobar'))
    expect(api.post).not.toHaveBeenCalled()
    await user.click(screen.getByTestId('revisar-confirmar'))
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/comercial/solicitudes/41/confirmar')
    })
  })

  it('soporta reprogramación: Revisar no aprueba y el POST ocurre solo al confirmar', async () => {
    const user = userEvent.setup()
    await renderVista()
    await user.click(screen.getByTestId('gestor-kpi-reprogramaciones'))
    const fila = await screen.findByTestId('gestor-fila-77')
    expect(within(fila).queryByRole('button', { name: 'Aprobar' })).toBeNull()
    await user.click(within(fila).getByRole('button', { name: 'Revisar' }))
    expect(await screen.findByTestId('revisar-comparativa-reprogramacion')).toBeTruthy()
    expect(api.post).not.toHaveBeenCalled()
    await user.click(screen.getByTestId('revisar-aprobar'))
    expect(screen.getByText('¿Confirmas aprobar esta reprogramación y enviarla a Recreación?')).toBeTruthy()
    expect(api.post).not.toHaveBeenCalled()
    await user.click(screen.getByTestId('revisar-confirmar'))
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/comercial/solicitudes/77/reprogramacion/aprobar')
    })
  })

  it('Devolver desde el modal abre el MotivoModal de validación', async () => {
    const user = userEvent.setup()
    await renderVista()
    await user.click(within(screen.getByTestId('gestor-fila-41')).getByRole('button', { name: 'Revisar' }))
    await user.click(await screen.findByTestId('revisar-devolver'))
    expect(screen.queryByTestId('revisar-solicitud-modal')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Devolver al promotor' })).toBeTruthy()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('clic en el cuerpo de la fila abre Revisar', async () => {
    const user = userEvent.setup()
    await renderVista()
    const fila = screen.getByTestId('gestor-fila-41')
    await user.click(within(fila).getByText('Banco Agrario'))
    expect(await screen.findByTestId('revisar-solicitud-modal')).toBeTruthy()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('clic en Devolver no abre Revisar', async () => {
    const user = userEvent.setup()
    await renderVista()
    const fila = screen.getByTestId('gestor-fila-41')
    await user.click(within(fila).getByRole('button', { name: 'Devolver' }))
    expect(screen.queryByTestId('revisar-solicitud-modal')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Devolver al promotor' })).toBeTruthy()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('clic en Revisar abre el modal una sola vez', async () => {
    const user = userEvent.setup()
    await renderVista()
    await user.click(within(screen.getByTestId('gestor-fila-41')).getByRole('button', { name: 'Revisar' }))
    expect(await screen.findAllByTestId('revisar-solicitud-modal')).toHaveLength(1)
    expect(api.post).not.toHaveBeenCalled()
  })

  it('clic en la tarjeta móvil abre Revisar', async () => {
    const user = userEvent.setup()
    await renderVista()
    const tarjeta = screen.getByTestId('gestor-fila-movil-41')
    await user.click(within(tarjeta).getByText('Dance Ball Fit'))
    expect(await screen.findByTestId('revisar-solicitud-modal')).toBeTruthy()
  })

  it('clic en un lote masivo abre Revisar lote', async () => {
    const user = userEvent.setup()
    mockCarga({
      cola: {
        en_validacion: [
          { ...solicitudValidacion, id: 101, lote_id: 9, lote_codigo: 'LM-009', empresa: 'Lote Andino' },
          { ...solicitudValidacion, id: 102, lote_id: 9, lote_codigo: 'LM-009', empresa: 'Lote Andino', fecha_evento: '2026-12-23' },
        ],
        reprogramaciones: [],
        devueltas_recreacion: [],
        en_correccion: [],
        por_programar: [],
        canceladas: [],
        conteos: { por_programar: 0, canceladas: 0 },
      },
      lista: [],
    })
    await renderVista()
    const lote = await screen.findByTestId('gestor-lote-9')
    await user.click(within(lote).getByText('Lote Andino'))
    expect(await screen.findByTestId('revisar-lote-modal')).toBeTruthy()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('muestra los chips Por programar y Canceladas con conteo y filtra el listado', async () => {
    const user = userEvent.setup()
    await renderVista()
    expect(screen.getByTestId('gestor-kpis').querySelectorAll('button')).toHaveLength(4)
    expect(screen.getByTestId('chip-por-programar')).toHaveTextContent('Por programar (1)')
    expect(screen.getByTestId('chip-canceladas')).toHaveTextContent('Canceladas (1)')

    await user.click(screen.getByTestId('chip-por-programar'))
    const filaPendiente = await screen.findByTestId('gestor-fila-88')
    expect(within(filaPendiente).getByText('Por programar')).toBeTruthy()
    expect(screen.queryByTestId('gestor-fila-41')).toBeNull()

    await user.click(screen.getByTestId('chip-canceladas'))
    const fila = await screen.findByTestId('gestor-fila-99')
    expect(within(fila).getByText('Cancelada')).toBeTruthy()
    expect(within(fila).getByText(/La empresa canceló el evento/)).toBeTruthy()
    await user.click(fila)
    expect(await screen.findByTestId('solicitud-detail-modal') || screen.getByText('Coomeva')).toBeTruthy()

    await user.click(screen.getByTestId('chip-canceladas'))
    expect(screen.getByTestId('gestor-filtro-todas').className).toMatch(/bg-\[#0F172A\]/)
  })
})
