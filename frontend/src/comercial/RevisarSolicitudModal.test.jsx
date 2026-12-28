import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../services/api'
import RevisarSolicitudModal from './RevisarSolicitudModal'

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

const solicitudValidacion = {
  id: 41,
  empresa: 'Banco Agrario - NIT 800.037.800-8',
  tipo_cliente: 'empresarial',
  estado: 'en validacion comercial',
  tipo_servicio: 'Dance Ball Fit',
  fecha_evento: '2026-12-22',
  hora_inicio: '18:00',
  hora_fin: '20:00',
  ciudad: 'Ibagué',
  direccion: 'Calle 10 # 3-20',
  cantidad_recreadores: 2,
  cantidad_personas: 40,
  tipo_publico: 'Adultos',
  contacto: 'Ana Pérez',
  telefono_email: '3001234567',
  observaciones: 'Llevar sonido',
  promotor_nombre: 'Laura Gómez',
}

const solicitudReprog = {
  ...solicitudValidacion,
  id: 77,
  empresa: 'SENA Regional Tolima',
  estado: 'en reprogramacion comercial',
  tipo_servicio: 'Pausa Activa',
  fecha_evento: '2026-12-30',
  hora_inicio: '09:00',
  hora_fin: '11:00',
  motivo_reprogramacion: 'La empresa pidió mover la actividad a otro día.',
  reprogramaciones: [{
    id: 9,
    solicitud_id: 77,
    version: 1,
    fecha_evento_anterior: '2026-12-18',
    hora_inicio_anterior: '10:00',
    hora_fin_anterior: '12:00',
    tipo_servicio_anterior: 'Rumba Kids',
    fecha_evento_nueva: '2026-12-30',
    hora_inicio_nueva: '09:00',
    hora_fin_nueva: '11:00',
    tipo_servicio_nueva: 'Pausa Activa',
    motivo: 'La empresa pidió mover la actividad a otro día.',
  }],
}

function renderModal(solicitud = solicitudValidacion, extras = {}) {
  const onClose = vi.fn()
  const onAprobar = vi.fn(() => Promise.resolve())
  const onDevolver = vi.fn()
  render(
    <RevisarSolicitudModal
      solicitud={solicitud}
      modo={solicitud.estado === 'en reprogramacion comercial' ? 'reprogramacion' : 'validacion'}
      empresas={[{ id: 1, nombre: 'Banco Agrario', nit: '860.003.020-1' }]}
      onClose={onClose}
      onAprobar={onAprobar}
      onDevolver={onDevolver}
      {...extras}
    />,
  )
  return { onClose, onAprobar, onDevolver }
}

describe('RevisarSolicitudModal', () => {
  beforeEach(() => {
    api.get.mockReset()
    api.post.mockReset()
    api.get.mockResolvedValue({ data: { ...solicitudValidacion, ciudad: 'Ibagué', contacto: 'Ana Pérez' } })
  })

  it('carga el detalle y no llama al API de aprobación al abrir', async () => {
    renderModal()
    expect(screen.getByTestId('revisar-solicitud-modal')).toBeTruthy()
    expect(screen.getByText('Solicitud #41')).toBeTruthy()
    expect(screen.getByRole('heading', { name: /Banco Agrario/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Aprobar solicitud' })).toBeTruthy()
    expect(screen.getByText('800.037.800-8')).toBeTruthy()
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/solicitudes/41')
    })
    expect(api.post).not.toHaveBeenCalled()
  })

  it('Aprobar solicitud pasa al paso 2 sin llamar al API', async () => {
    const user = userEvent.setup()
    const { onAprobar } = renderModal()
    await user.click(screen.getByTestId('revisar-aprobar'))
    expect(screen.getByTestId('revisar-pie-paso2')).toBeTruthy()
    expect(screen.getByText('¿Confirmas aprobar esta solicitud y enviarla a Recreación?')).toBeTruthy()
    expect(onAprobar).not.toHaveBeenCalled()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('Volver regresa al paso 1 sin cerrar el modal', async () => {
    const user = userEvent.setup()
    const { onClose, onAprobar } = renderModal()
    await user.click(screen.getByTestId('revisar-aprobar'))
    await user.click(screen.getByTestId('revisar-volver'))
    expect(screen.getByTestId('revisar-pie-paso1')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Aprobar solicitud' })).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
    expect(onAprobar).not.toHaveBeenCalled()
  })

  it('solo Sí, confirmar aprobación dispara el handler', async () => {
    const user = userEvent.setup()
    const { onAprobar, onClose } = renderModal()
    await user.click(screen.getByTestId('revisar-aprobar'))
    expect(onAprobar).not.toHaveBeenCalled()
    await user.click(screen.getByTestId('revisar-confirmar'))
    await waitFor(() => {
      expect(onAprobar).toHaveBeenCalledTimes(1)
      expect(onAprobar).toHaveBeenCalledWith(41)
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('soporta el flujo de reprogramación con comparativa y confirmación propia', async () => {
    api.get.mockResolvedValue({ data: solicitudReprog })
    const user = userEvent.setup()
    const { onAprobar } = renderModal(solicitudReprog)
    expect(screen.getByTestId('revisar-comparativa-reprogramacion')).toBeTruthy()
    expect(screen.getByText('La empresa pidió mover la actividad a otro día.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Aprobar reprogramación' })).toBeTruthy()
    await user.click(screen.getByTestId('revisar-aprobar'))
    expect(screen.getByText('¿Confirmas aprobar esta reprogramación y enviarla a Recreación?')).toBeTruthy()
    expect(onAprobar).not.toHaveBeenCalled()
    await user.click(screen.getByTestId('revisar-confirmar'))
    await waitFor(() => {
      expect(onAprobar).toHaveBeenCalledWith(77)
    })
  })

  it('Devolver cierra el flujo de revisión y entrega el tipo correcto', async () => {
    const user = userEvent.setup()
    const { onDevolver, onAprobar } = renderModal()
    await user.click(screen.getByTestId('revisar-devolver'))
    expect(onDevolver).toHaveBeenCalledWith(expect.objectContaining({ id: 41 }), 'validacion')
    expect(onAprobar).not.toHaveBeenCalled()
  })

  it('si el API falla mantiene el modal usable', async () => {
    const user = userEvent.setup()
    const onAprobar = vi.fn(() => Promise.reject({ response: { status: 409, data: { detail: 'La solicitud ya no está en validación' } } }))
    const onClose = vi.fn()
    render(
      <RevisarSolicitudModal
        solicitud={solicitudValidacion}
        modo="validacion"
        onClose={onClose}
        onAprobar={onAprobar}
        onDevolver={vi.fn()}
      />,
    )
    await user.click(screen.getByTestId('revisar-aprobar'))
    await user.click(screen.getByTestId('revisar-confirmar'))
    await waitFor(() => {
      expect(screen.getByTestId('revisar-error').textContent).toMatch(/validación/)
    })
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByTestId('revisar-confirmar')).toHaveProperty('disabled', false)
  })
})
