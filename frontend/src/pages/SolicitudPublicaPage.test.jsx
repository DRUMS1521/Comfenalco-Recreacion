import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SolicitudPublicaPage from './SolicitudPublicaPage'
import publicApi from '../services/publicApi'

vi.mock('../services/publicApi', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

function renderPublica(token = 'abc123') {
  return render(
    <MemoryRouter initialEntries={[`/solicitud/${token}`]}>
      <Routes>
        <Route path="/solicitud/:token" element={<SolicitudPublicaPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('SolicitudPublicaPage', () => {
  beforeEach(() => {
    publicApi.get.mockReset()
    publicApi.post.mockReset()
  })

  it('muestra la pantalla amigable si el enlace no está activo', async () => {
    publicApi.get.mockResolvedValue({ data: { activo: false } })
    renderPublica()
    expect(await screen.findByTestId('enlace-inactivo')).toHaveTextContent('Este enlace ya no está activo')
    expect(screen.getByText(/Solicita uno nuevo a Recreación/)).toBeTruthy()
  })

  it('radica una solicitud y muestra el número de radicado', async () => {
    const user = userEvent.setup()
    publicApi.get.mockResolvedValue({
      data: {
        activo: true,
        tipos_actividad: ['Fiesta Infantil', 'Baby Shower', 'Otro'],
      },
    })
    publicApi.post.mockResolvedValue({
      data: {
        radicado: 88,
        resumen: {
          nombre: 'Laura Méndez',
          area: 'Talento Humano',
          fecha_evento: '2026-12-30',
          hora_inicio: '09:00',
          hora_fin: '11:00',
          ciudad: 'Ibagué',
          direccion: 'Auditorio',
          tipo_servicio: 'Fiesta Infantil',
          contacto: 'Laura Méndez',
          telefono_email: '3005556677',
          observaciones: '',
        },
      },
    })

    renderPublica()
    expect(await screen.findByTestId('form-solicitud-publica')).toBeTruthy()

    await user.type(screen.getByTestId('campo-nombre'), 'Laura Méndez')
    await user.type(screen.getByTestId('campo-area'), 'Talento Humano')
    await user.type(screen.getByTestId('campo-fecha'), '2026-12-30')
    await user.type(screen.getByTestId('campo-hora-inicio'), '09:00')
    await user.type(screen.getByTestId('campo-hora-fin'), '11:00')
    await user.type(screen.getByTestId('campo-ciudad'), 'Ibagué')
    await user.type(screen.getByTestId('campo-direccion'), 'Auditorio')
    await user.selectOptions(screen.getByTestId('campo-tipo'), 'Fiesta Infantil')
    await user.type(screen.getByTestId('campo-contacto'), 'Laura Méndez')
    await user.type(screen.getByTestId('campo-telefono'), '3005556677')
    await user.click(screen.getByTestId('btn-enviar-solicitud'))

    expect(await screen.findByTestId('confirmacion-radicado')).toHaveTextContent('Radicado #88')
    expect(screen.getByTestId('btn-otra-solicitud')).toBeTruthy()
  })

  it('rechaza hora de fin menor o igual a la de inicio', async () => {
    const user = userEvent.setup()
    publicApi.get.mockResolvedValue({ data: { activo: true, tipos_actividad: ['Otro'] } })
    renderPublica()
    await screen.findByTestId('form-solicitud-publica')
    await user.type(screen.getByTestId('campo-hora-inicio'), '11:00')
    await user.type(screen.getByTestId('campo-hora-fin'), '10:00')
    await user.click(screen.getByTestId('btn-enviar-solicitud'))
    expect(await screen.findByText('La hora de fin debe ser mayor a la de inicio')).toBeTruthy()
    expect(publicApi.post).not.toHaveBeenCalled()
  })
})
