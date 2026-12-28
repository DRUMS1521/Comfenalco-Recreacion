import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../services/api'
import SolicitudModal from './SolicitudModal'

const authState = { user: { username: 'jennifer', cargo: 'Secretaria de Recreación', is_admin: true } }

vi.mock('../services/api', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}))
vi.mock('../hooks/useAuth', () => ({ default: () => authState }))
vi.mock('./MapPickerLazy', () => ({ default: () => <div data-testid="mapa-mock" /> }))
vi.mock('../utils/notify', () => ({ notify: { error: vi.fn(), success: vi.fn(), apiError: vi.fn() } }))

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

describe('SolicitudModal — varias fechas', () => {
  beforeEach(() => {
    mockMatchMedia()
    api.get.mockResolvedValue({ data: [] })
    api.post.mockResolvedValue({ data: { id: 1 } })
  })

  it('mantiene una fecha por defecto y abre el asistente masivo', async () => {
    const user = userEvent.setup()
    render(<SolicitudModal onClose={vi.fn()} onSuccess={vi.fn()} />)
    expect(screen.getByTestId('modo-fechas-una')).toHaveAttribute('aria-checked', 'true')
    expect(document.querySelector('input[name="fecha_evento"]')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Enviar Solicitud' })).toBeInTheDocument()

    await user.click(screen.getByTestId('modo-fechas-varias'))
    expect(screen.getByTestId('panel-varias-fechas')).toBeInTheDocument()
    expect(screen.getByTestId('masiva-omitir-festivos')).toBeChecked()
    expect(screen.getByTestId('masiva-calendario')).toBeInTheDocument()
    expect(screen.getByTestId('masiva-atajo-1m')).toBeInTheDocument()
    expect(screen.getByTestId('masiva-atajo-anio')).toBeInTheDocument()
    expect(screen.getByTestId('masiva-leyenda')).toHaveTextContent('Verde = seleccionada')
    expect(screen.getByRole('button', { name: /Enviar solicitud masiva/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar' }).className).toMatch(/DC2626|btn-cancel/)
  })

  it('genera fechas omitiendo festivos y permite marcar el calendario', async () => {
    const user = userEvent.setup()
    render(<SolicitudModal onClose={vi.fn()} onSuccess={vi.fn()} />)
    await user.click(screen.getByTestId('modo-fechas-varias'))
    fireEvent.change(screen.getByTestId('masiva-desde'), { target: { value: '2027-01-04' } })
    fireEvent.change(screen.getByTestId('masiva-hasta'), { target: { value: '2027-01-25' } })
    await user.click(screen.getByTitle('Lunes'))
    await user.click(screen.getByTestId('masiva-generar'))
    expect(await screen.findByTestId('masiva-festivos-omitidos')).toHaveTextContent('Se omitieron')
    expect(screen.getByTestId('masiva-resumen-vivo')).toHaveTextContent('fecha')
  })
})
