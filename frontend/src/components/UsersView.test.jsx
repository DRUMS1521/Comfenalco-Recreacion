import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../contexts/AuthContext'
import { writeAuth } from '../services/authStorage'
import UsersView from './UsersView'
import api from '../services/api'

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}))

const USUARIOS = [
  {
    id: 1,
    username: 'adriana.barbosa',
    full_name: 'Adriana Barbosa',
    email: 'adriana.barbosa@comfenalcotolima.com',
    cargo: 'Jefe de Recreación',
    is_active: true,
    is_super_admin: true,
    is_admin: true,
  },
  {
    id: 2,
    username: 'promotor.ibague',
    full_name: 'Laura Gómez',
    email: 'laura@comfenalcotolima.com',
    cargo: 'Promotor Comercial - Ibagué',
    is_active: true,
    is_promotor: true,
  },
  {
    id: 3,
    username: 'promotor.espinal',
    full_name: 'Carlos Ruiz',
    email: 'carlos@comfenalcotolima.com',
    cargo: 'Promotor Comercial - Espinal',
    is_active: true,
    is_promotor: true,
  },
  {
    id: 4,
    username: 'recreador.uno',
    full_name: 'Gabriel Vaquiro',
    email: 'gabriel@comfenalcotolima.com',
    cargo: 'Recreador',
    is_active: true,
    is_recreador: true,
  },
  {
    id: 5,
    username: 'inactivo.uno',
    full_name: 'Usuario Inactivo',
    email: 'inactivo@comfenalcotolima.com',
    cargo: 'Recreador',
    is_active: false,
    is_recreador: true,
  },
]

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

function renderUsers() {
  writeAuth({
    username: 'adriana.barbosa',
    full_name: 'Adriana Barbosa',
    is_admin: true,
    is_super_admin: true,
    access_token: 'test-token',
  })
  return render(
    <AuthProvider>
      <UsersView />
    </AuthProvider>,
  )
}

describe('UsersView KPIs', () => {
  beforeEach(() => {
    mockMatchMedia()
    localStorage.clear()
    sessionStorage.clear()
    api.get.mockResolvedValue({ data: USUARIOS })
  })

  it('pinta las 4 tarjetas KPI con Gradiente Vivo Ejecutivo opaco', async () => {
    renderUsers()

    await waitFor(() => {
      expect(screen.getByTestId('users-kpis')).toBeTruthy()
    })

    const kpis = screen.getByTestId('users-kpis')
    const cards = kpis.querySelectorAll('.kpi-card')
    expect(cards).toHaveLength(4)

    expect(screen.getByTestId('kpi-activos')).toHaveTextContent('4')
    expect(cards[0].getAttribute('style') || '').toMatch(/22,\s*163,\s*74|#16A34A/i)
    expect(cards[0]).toHaveTextContent('Usuarios activos')
    expect(cards[0]).toHaveTextContent('80% del total')
    expect(cards[0].querySelector('.bg-white\\/20, [class*="bg-white/20"]')).toBeTruthy()

    expect(screen.getByTestId('kpi-promotores')).toHaveTextContent('2')
    expect(cards[1].getAttribute('style') || '').toMatch(/245,\s*158,\s*11|#F59E0B/i)
    expect(cards[1]).toHaveTextContent('Promotores')
    expect(cards[1]).toHaveTextContent(/sede/)
    expect(cards[1]).toHaveTextContent(/Ibagué|Espinal/)

    expect(screen.getByTestId('kpi-recreadores')).toHaveTextContent('1')
    expect(cards[2].getAttribute('style') || '').toMatch(/37,\s*99,\s*235|#2563EB/i)
    expect(cards[2]).toHaveTextContent('Activos en operación')

    const inactivos = screen.getByTestId('kpi-inactivos')
    expect(inactivos).toHaveTextContent('1')
    expect(inactivos.getAttribute('style') || '').toMatch(/220,\s*38,\s*38|#DC2626/i)
    expect(inactivos).toHaveTextContent('Sin acceso')
  })

  it('la tarjeta Inactivos filtra el listado al hacer clic', async () => {
    const user = userEvent.setup()
    renderUsers()

    await waitFor(() => {
      expect(screen.getByTestId('kpi-inactivos')).toBeTruthy()
    })

    await user.click(screen.getByTestId('kpi-inactivos'))
    expect(screen.getByTestId('kpi-inactivos')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('tab', { name: /Inactivos/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByText('Usuario Inactivo').length).toBeGreaterThan(0)
  })
})
