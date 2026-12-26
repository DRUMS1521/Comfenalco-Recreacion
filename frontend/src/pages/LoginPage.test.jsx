import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../contexts/AuthContext'
import { ThemeProvider } from '../contexts/ThemeContext'
import { loginRequest } from '../services/auth'
import LoginPage from './LoginPage'

vi.mock('../services/auth', () => ({
  loginRequest: vi.fn(),
}))

vi.mock('../utils/notify', () => ({
  notify: {
    error: vi.fn(),
    success: vi.fn(),
    apiError: vi.fn(),
  },
}))

function mockMatchMedia({ desktop = true } = {}) {
  window.matchMedia = vi.fn((query) => ({
    matches:
      (query.includes('min-width: 1024px') && desktop)
      || (query.includes('prefers-reduced-motion') && false)
      || (query.includes('pointer: coarse') && false),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

function renderLogin() {
  return render(
    <ThemeProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={['/login']}>
          <LoginPage />
        </MemoryRouter>
      </AuthProvider>
    </ThemeProvider>,
  )
}

describe('LoginPage — Split Executive', () => {
  beforeEach(() => {
    mockMatchMedia({ desktop: true })
    loginRequest.mockReset()
    localStorage.clear()
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1)
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
  })

  it('renderiza la marca, el formulario y los campos de acceso', () => {
    renderLogin()
    expect(screen.getByRole('heading', { name: 'Comfenalco' })).toBeTruthy()
    expect(screen.getByText('TOLIMA')).toBeTruthy()
    expect(screen.getByText('ACCESO SEGURO')).toBeTruthy()
    expect(screen.getByRole('heading', { name: /Bienvenido/ })).toBeTruthy()
    expect(screen.getByLabelText('Usuario')).toBeTruthy()
    expect(screen.getByLabelText('Contraseña')).toBeTruthy()
    expect(screen.getByPlaceholderText('tu.usuario')).toBeTruthy()
    expect(screen.getByPlaceholderText('••••••••')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Ingresar/ })).toBeTruthy()
    expect(screen.getByText('RECREACIÓN')).toBeTruthy()
    expect(screen.getByText('TURISMO')).toBeTruthy()
    expect(screen.getByText('GESTIÓN')).toBeTruthy()
  })

  it('muestra y oculta la contraseña', async () => {
    const user = userEvent.setup()
    renderLogin()
    const password = screen.getByLabelText('Contraseña')
    expect(password).toHaveAttribute('type', 'password')

    await user.click(screen.getByRole('button', { name: 'Mostrar contraseña' }))
    expect(password).toHaveAttribute('type', 'text')

    await user.click(screen.getByRole('button', { name: 'Ocultar contraseña' }))
    expect(password).toHaveAttribute('type', 'password')
  })

  it('envía las credenciales al autenticar', async () => {
    const user = userEvent.setup()
    loginRequest.mockResolvedValue({
      data: { username: 'ana.perez', full_name: 'Ana Pérez', token: 't' },
    })
    renderLogin()

    await user.type(screen.getByLabelText('Usuario'), 'ana.perez')
    await user.type(screen.getByLabelText('Contraseña'), 'secreto')
    await user.click(screen.getByRole('button', { name: /Ingresar/ }))

    await waitFor(() => {
      expect(loginRequest).toHaveBeenCalledWith('ana.perez', 'secreto')
    })
  })

  it('muestra la alerta de error si las credenciales fallan', async () => {
    const user = userEvent.setup()
    loginRequest.mockRejectedValue({
      response: { data: { detail: 'Usuario o contraseña incorrectos' } },
    })
    renderLogin()

    await user.type(screen.getByLabelText('Usuario'), 'ana.perez')
    await user.type(screen.getByLabelText('Contraseña'), 'mala')
    await user.click(screen.getByRole('button', { name: /Ingresar/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo iniciar sesión')
  })
})
