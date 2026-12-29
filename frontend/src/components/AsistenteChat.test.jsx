import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AsistenteChat from './AsistenteChat'
import { VistaPanelProvider } from '../contexts/VistaPanelContext'
import { clavesChat, limpiarChatTommy } from '../utils/asistenteStorage'
import api from '../services/api'

const authState = { user: null }

vi.mock('../hooks/useAuth', () => ({
  default: () => authState,
}))

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

vi.mock('./TommyIcon', () => ({
  default: () => <span data-testid="tommy-icon" />,
}))

const ADMIN = {
  id: 11,
  username: 'jennifer',
  full_name: 'Jennifer',
  cargo: 'Secretaria de Recreación',
  is_admin: true,
}

const PROMOTOR = {
  id: 22,
  username: 'promotor1',
  full_name: 'Laura Gómez',
  cargo: 'Promotor Comercial',
  is_promotor: true,
}

function Ubicacion() {
  const loc = useLocation()
  return <div data-testid="loc">{loc.search}</div>
}

function renderChat() {
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <VistaPanelProvider user={authState.user}>
        <Ubicacion />
        <AsistenteChat onNavegar={() => {}} />
      </VistaPanelProvider>
    </MemoryRouter>,
  )
}

describe('AsistenteChat — aislamiento y tarjetas', () => {
  beforeEach(() => {
    sessionStorage.clear()
    authState.user = ADMIN
    api.get.mockResolvedValue({
      data: { respuesta: 'Hola Jennifer', sugerencias: [], contexto: 'hoy' },
    })
    api.post.mockReset()
    window.matchMedia = vi.fn((query) => ({
      matches: Boolean(query.includes('prefers-reduced-motion')),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
  })

  it('guarda el historial con user.id y rol, no en la clave global', async () => {
    const user = userEvent.setup()
    renderChat()
    await user.click(screen.getByLabelText('Abrir el asistente Tommy'))
    await waitFor(() => expect(screen.getByText(/Hola Jennifer/)).toBeInTheDocument())

    const claves = clavesChat(ADMIN)
    expect(sessionStorage.getItem(claves.chat)).toBeTruthy()
    expect(sessionStorage.getItem('asistente_chat')).toBeNull()
  })

  it('no muestra el historial de otro usuario en un equipo compartido', async () => {
    const clavesAdmin = clavesChat(ADMIN)
    sessionStorage.setItem(clavesAdmin.chat, JSON.stringify([
      { autor: 'asistente', texto: 'Mensaje secreto de Jennifer', hora: '10:00' },
    ]))
    sessionStorage.setItem(clavesAdmin.modo, 'abierto')

    authState.user = PROMOTOR
    api.get.mockResolvedValue({
      data: { respuesta: 'Hola Laura', sugerencias: [], contexto: 'hoy' },
    })
    renderChat()
    await waitFor(() => expect(screen.queryByText('Mensaje secreto de Jennifer')).not.toBeInTheDocument())
  })

  it('limpiarChatTommy borra claves viejas y las aisladas por usuario', () => {
    sessionStorage.setItem('asistente_chat', 'viejo')
    sessionStorage.setItem(clavesChat(ADMIN).chat, 'admin')
    sessionStorage.setItem('otra_clave', 'sigue')
    limpiarChatTommy()
    expect(sessionStorage.getItem('asistente_chat')).toBeNull()
    expect(sessionStorage.getItem(clavesChat(ADMIN).chat)).toBeNull()
    expect(sessionStorage.getItem('otra_clave')).toBe('sigue')
  })

  it('una tarjeta con id de solicitud es clicable y abre ?solicitud=', async () => {
    const user = userEvent.setup()
    api.post.mockResolvedValue({
      data: {
        respuesta: 'Encontré la solicitud',
        tipo: 'actividades',
        items: [{
          id: 123,
          tipo: 'solicitud',
          titulo: '#123 · Banco Agrario',
          subtitulo:  '09:00–11:00',
          estado: 'programado',
        }],
        sugerencias: [],
        contexto_conversacion: {},
      },
    })
    renderChat()
    await user.click(screen.getByLabelText('Abrir el asistente Tommy'))
    await waitFor(() => expect(screen.getByPlaceholderText(/Escríbele a Tommy/)).toBeInTheDocument())
    await user.type(screen.getByPlaceholderText(/Escríbele a Tommy/), 'solicitud #123')
    await user.click(screen.getByTitle('Enviar'))
    const tarjeta = await screen.findByRole('button', { name: 'Abrir solicitud #123' })
    expect(screen.getByText('Abrir #123')).toBeInTheDocument()
    await user.click(tarjeta)
    await waitFor(() => {
      expect(screen.getByTestId('loc').textContent).toContain('solicitud=123')
    })
  })
})
