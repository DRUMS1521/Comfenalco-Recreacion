import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import AppTopbar from './AppTopbar'

vi.mock('../hooks/useAuth', () => ({
  default: () => ({
    user: {
      full_name: 'Super Admin Sistemas',
      username: 'superadmin',
      cargo: 'Super Admin de Sistemas',
    },
  }),
}))

vi.mock('../contexts/ThemeContext', () => ({
  default: () => ({
    isDark: false,
    toggleTheme: () => {},
  }),
}))

vi.mock('../contexts/NotificacionesContext', () => ({
  default: () => null,
}))

describe('AppTopbar', () => {
  it('muestra nombre y cargo con contraste sobre el fondo ejecutivo oscuro', () => {
    render(<AppTopbar />)

    const nombre = screen.getByTestId('topbar-user-name')
    const cargo = screen.getByTestId('topbar-user-cargo')

    expect(nombre).toHaveTextContent('Super Admin Sistemas')
    expect(cargo).toHaveTextContent('Super Admin de Sistemas')
    expect(nombre.className).toContain('text-white')
    expect(cargo.className).toContain('text-slate-300')
    expect(screen.getByAltText('Comfenalco Tolima').className).toContain('bg-white')
    expect(screen.getByTestId('theme-toggler')).toBeInTheDocument()
  })
})
