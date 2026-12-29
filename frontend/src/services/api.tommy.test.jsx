import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clavesChat } from '../utils/asistenteStorage'

vi.mock('./authStorage', () => ({
  clearAuthStorage: vi.fn(),
  readAccessToken: vi.fn(() => 'tok'),
}))

describe('api 401 — limpia el chat de Tommy', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.resetModules()
  })

  it('un 401 borra las claves de Tommy y dispara auth:logout', async () => {
    sessionStorage.setItem('asistente_chat', 'viejo')
    sessionStorage.setItem(clavesChat({ id: 11, cargo: 'Secretaria de Recreación' }).chat, 'admin')
    const oyente = vi.fn()
    window.addEventListener('auth:logout', oyente)

    const axios = await import('axios')
    const api = (await import('./api')).default
    const error = { response: { status: 401 } }
    const rejected = api.interceptors.response.handlers[0].rejected
    await rejected(error).catch(() => {})

    expect(sessionStorage.getItem('asistente_chat')).toBeNull()
    expect(oyente).toHaveBeenCalled()
    window.removeEventListener('auth:logout', oyente)
    expect(axios).toBeTruthy()
  })
})
