import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../services/api'
import ProgramarLoteModal from './ProgramarLoteModal'

vi.mock('../services/api', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}))
vi.mock('../utils/notify', () => ({
  notify: { error: vi.fn(), success: vi.fn(), apiError: vi.fn() },
}))

const lote = {
  id: 9,
  codigo: 'LOTE-2026-0001',
  empresa: 'Banco Agrario',
  tipo_servicio: 'Dance Ball Fit',
  municipio: 'Ibagué',
  direccion: 'Cra 5',
  contacto: 'Ana Pérez',
  telefono_email: '3001234567',
  hora_inicio_base: '18:00',
  hora_fin_base: '19:00',
  total_fechas: 3,
  programadas: 1,
  fechas: [
    { id: 1, fecha: '2027-01-07', hora_inicio: '18:00', hora_fin: '19:00', estado: 'programado', recreadores_asignados: [{ id: 4, username: 'recre1', full_name: 'Gabriel Vaquiro' }] },
    { id: 2, fecha: '2027-01-14', hora_inicio: '18:00', hora_fin: '19:00', estado: 'pendiente', recreadores_asignados: [] },
    { id: 3, fecha: '2027-01-21', hora_inicio: '18:00', hora_fin: '19:00', estado: 'pendiente', recreadores_asignados: [] },
  ],
}

const disponibilidad = {
  recreadores: [
    { id: 5, nombre: 'Andres Garcia', disponible: true, horas_semana: 2, conflicto: null },
    { id: 4, nombre: 'Gabriel Vaquiro', disponible: false, horas_semana: 6, conflicto: { solicitud_id: 88, empresa: 'Alpina', hora_inicio: '18:00', hora_fin: '19:00' } },
  ],
}

describe('ProgramarLoteModal', () => {
  beforeEach(() => {
    window.matchMedia = vi.fn((query) => ({
      matches: query.includes('prefers-reduced-motion') || query.includes('pointer: coarse'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
    api.get.mockImplementation((url) => {
      if (url === '/lotes/9') return Promise.resolve({ data: lote })
      if (String(url).includes('/disponibilidad-mes')) {
        return Promise.resolve({
          data: {
            mes: '2027-01',
            libres: [{ solicitud_id: 3, fecha: '2027-01-21', hora_inicio: '18:00', hora_fin: '19:00' }],
            con_choque: [{ solicitud_id: 2, fecha: '2027-01-14', hora_inicio: '18:00', hora_fin: '19:00', choques: [{ nombre: 'Andres Garcia', empresa: 'Alpina' }] }],
          },
        })
      }
      if (String(url).includes('/disponibilidad')) return Promise.resolve({ data: disponibilidad })
      return Promise.resolve({ data: [] })
    })
    api.post.mockResolvedValue({ data: { lote: { ...lote, programadas: 2 }, solicitud: { estado: 'programado' } } })
  })

  it('muestra maestro-detalle, ocupados y pie limpio', async () => {
    render(<ProgramarLoteModal loteId={9} onClose={vi.fn()} onSuccess={vi.fn()} />)
    expect(await screen.findByTestId('programar-lote-modal')).toBeInTheDocument()
    expect(screen.getByText(/1 \/ 3 programadas/)).toBeInTheDocument()
    expect(screen.getByTestId('tab-pendientes')).toHaveTextContent('Pendientes (2)')
    expect(screen.getByTestId('tab-programadas')).toHaveTextContent('Ya programadas (1)')
    expect(await screen.findByTestId('recreador-disponible-5')).toHaveTextContent('2h esta semana')
    expect(screen.getByTestId('recreador-ocupado-4')).toHaveTextContent('Ocupado')
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeInTheDocument()
    expect(screen.getByTestId('cancelar-pendientes').className).toMatch(/btn-cancel|DC2626/)
  })

  it('muestra el choque 409 sin cerrar el modal', async () => {
    const user = userEvent.setup()
    api.post.mockRejectedValue({ response: { status: 409, data: { detail: 'No se puede asignar: hay un choque de horario.' } } })
    render(<ProgramarLoteModal loteId={9} onClose={vi.fn()} onSuccess={vi.fn()} />)
    await screen.findByTestId('recreador-disponible-5')
    await user.click(screen.getByTestId('recreador-disponible-5'))
    await user.click(screen.getByTestId('programar-esta-fecha'))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('choque de horario')
    })
    expect(screen.getByTestId('programar-lote-modal')).toBeInTheDocument()
  })

  it('abre el panel de fechas libres del mes con confirmación', async () => {
    const user = userEvent.setup()
    render(<ProgramarLoteModal loteId={9} onClose={vi.fn()} onSuccess={vi.fn()} />)
    await screen.findByTestId('recreador-disponible-5')
    await user.click(screen.getByTestId('recreador-disponible-5'))
    await user.click(await screen.findByTestId('ver-fechas-libres-mes'))
    expect(await screen.findByTestId('panel-fechas-libres-mes')).toBeInTheDocument()
    expect(screen.getByTestId('fecha-choque-2')).toHaveTextContent('Choque')
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByTestId('confirmar-programar-mes')).toHaveTextContent('Sí, programar 1 fechas libres')
  })
})
