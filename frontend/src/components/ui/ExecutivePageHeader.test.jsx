import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ExecutivePageHeader from './ExecutivePageHeader'

vi.mock('../../hooks/useAuth', () => ({
  default: () => ({
    user: { full_name: 'Adriana Barbosa', username: 'adriana.barbosa' },
  }),
}))

describe('ExecutivePageHeader', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-26T09:00:00'))
    window.matchMedia = vi.fn((query) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('muestra saludo, título, subtítulo y acciones', () => {
    render(
      <ExecutivePageHeader
        title="Empresas"
        subtitle="Consulta el directorio, sucursales y el perfil 360 de cada empresa afiliada."
        actions={<button type="button">+ Registrar</button>}
      />,
    )

    expect(screen.getByTestId('executive-header-greeting')).toHaveTextContent('Buenos días, Adriana')
    expect(screen.getByRole('heading', { name: 'Empresas' })).toBeTruthy()
    expect(screen.getByText('Consulta el directorio, sucursales y el perfil 360 de cada empresa afiliada.')).toBeTruthy()
    expect(screen.getByRole('button', { name: '+ Registrar' })).toBeTruthy()
    expect(screen.getByTestId('hexagon-pattern')).toBeTruthy()
  })

  it('permite ocultar el saludo y mostrar un kicker', () => {
    render(
      <ExecutivePageHeader
        title="Historial de Solicitudes"
        kicker="Control y auditoría"
        showGreeting={false}
        overlap={false}
      />,
    )

    expect(screen.queryByTestId('executive-header-greeting')).toBeNull()
    expect(screen.getByText('Control y auditoría')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Historial de Solicitudes' })).toBeTruthy()
  })
})
