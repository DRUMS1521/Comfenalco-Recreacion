import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider, useAuthContext } from './AuthContext'
import { clavesChat } from '../utils/asistenteStorage'
import api from '../services/api'

vi.mock('../services/api', () => ({
  default: {
    post: vi.fn(() => Promise.resolve({ data: {} })),
  },
}))

const ADMIN = {
  id: 11,
  username: 'jennifer',
  full_name: 'Jennifer',
  cargo: 'Secretaria de Recreación',
  access_token: 'tok-admin',
}

function Panel() {
  const { login, logout } = useAuthContext()
  return (
    <div>
      <button type="button" onClick={() => login(ADMIN)}>entrar</button>
      <button type="button" onClick={() => logout()}>salir</button>
    </div>
  )
}

describe('AuthContext — limpia el chat de Tommy', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    api.post.mockResolvedValue({ data: {} })
  })

  it('login borra el historial del usuario anterior', async () => {
    sessionStorage.setItem('asistente_chat', 'previo')
    sessionStorage.setItem(clavesChat(ADMIN).chat, 'previo-admin')
    const user = userEvent.setup()
    render(<AuthProvider><Panel /></AuthProvider>)
    await user.click(screen.getByText('entrar'))
    expect(sessionStorage.getItem('asistente_chat')).toBeNull()
    expect(sessionStorage.getItem(clavesChat(ADMIN).chat)).toBeNull()
  })

  it('logout borra el historial de Tommy', async () => {
    const user = userEvent.setup()
    render(<AuthProvider><Panel /></AuthProvider>)
    await user.click(screen.getByText('entrar'))
    sessionStorage.setItem(clavesChat(ADMIN).chat, 'durante-sesion')
    await user.click(screen.getByText('salir'))
    expect(sessionStorage.getItem(clavesChat(ADMIN).chat)).toBeNull()
  })
})
