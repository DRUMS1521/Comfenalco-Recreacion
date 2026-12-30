import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../services/api'
import SolicitudDetailModal from './SolicitudDetailModal'
import { BTN_CANCEL } from './ui/btnCancel'

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

const solicitud = {
  id: 22,
  empresa: 'Coomeva',
  estado: 'programado',
  tipo_servicio: 'Rumba Dorada',
  fecha_evento: '2026-12-30',
  hora_inicio: '09:00',
  hora_fin: '11:00',
  ciudad: 'Ibagué',
  direccion: 'Cra 5 #10-20',
  cantidad_recreadores: 2,
  cantidad_personas: 40,
  tipo_publico: 'Adultos',
  contacto: 'Ana Pérez',
  telefono_email: '3001234567',
  user_full_name: 'Laura Gómez',
  user_username: 'promotor1',
}

describe('SolicitudDetailModal', () => {
  beforeEach(() => {
    api.get.mockReset()
    api.get.mockResolvedValue({
      data: {
        historial: [
          {
            id: 1,
            accion: 'creada',
            accion_etiqueta: 'Solicitud creada',
            created_at: '2026-12-01T10:00:00-05:00',
            usuario_nombre: 'Laura Gómez',
            usuario_rol: 'Promotor Comercial',
            resumen: 'Solicitud creada',
          },
          {
            id: 2,
            accion: 'asignada',
            accion_etiqueta: 'Programada',
            created_at: '2026-12-02T09:00:00-05:00',
            usuario_nombre: 'Jennifer',
            usuario_rol: 'Secretaria de Recreación',
          },
        ],
      },
    })
  })

  it('muestra Reprogramar y Solicitar cancelación y cierra el detalle al pulsarlos', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const onReprogramar = vi.fn()
    const onSolicitarCancelacion = vi.fn()

    render(
      <SolicitudDetailModal
        solicitud={solicitud}
        onClose={onClose}
        onReprogramar={onReprogramar}
        onSolicitarCancelacion={onSolicitarCancelacion}
      />,
    )

    const reprogramar = screen.getByRole('button', { name: 'Reprogramar' })
    const cancelar = screen.getByRole('button', { name: 'Solicitar cancelación' })
    const cerrar = screen.getByRole('button', { name: 'Cerrar' })
    expect(reprogramar.className).toContain('bg-[#D97706]')
    expect(reprogramar.className).toContain('hover:bg-[#B45309]')
    expect(reprogramar.className).toContain('text-white')
    expect(reprogramar.className).toContain('font-semibold')
    expect(reprogramar.className).not.toContain('btn-outline')
    expect(cancelar.className).toContain('bg-[#DC2626]')
    expect(cancelar.className).toContain('hover:bg-[#B91C1C]')
    expect(cancelar.className).toContain('text-white')
    expect(cancelar.className).toContain('font-semibold')
    expect(cancelar.className).toContain(BTN_CANCEL)
    expect(cancelar.className).not.toContain('btn-outline')
    expect(cerrar.className).toContain('btn-secondary')

    await user.click(screen.getByRole('button', { name: 'Reprogramar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onReprogramar).toHaveBeenCalledWith(solicitud)

    onClose.mockClear()
    await user.click(screen.getByRole('button', { name: 'Solicitar cancelación' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onSolicitarCancelacion).toHaveBeenCalledWith(solicitud)
  })

  it('oculta las acciones cuando el caller no pasa callbacks', () => {
    render(<SolicitudDetailModal solicitud={solicitud} onClose={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Reprogramar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Solicitar cancelación' })).toBeNull()
  })

  it('muestra Desasignar junto a cada recreador y abre el modal de confirmación', async () => {
    const user = userEvent.setup()
    render(
      <SolicitudDetailModal
        solicitud={{
          ...solicitud,
          cantidad_recreadores: 1,
          recreadores_asignados: [{ id: 4, username: 'recre1', full_name: 'Gabriel Vaquiro' }],
        }}
        user={{ is_admin: true, is_super_admin: false }}
        onDesasignado={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    await user.click(screen.getByTestId('btn-desasignar-4'))
    expect(screen.getByTestId('modal-desasignar-recreador')).toBeTruthy()
    expect(screen.getByTestId('aviso-ultimo-recreador')).toHaveTextContent('Por programar')
  })

  it('no muestra en la línea de tiempo la desasignación ni el motivo interno al promotor', async () => {
    api.get.mockResolvedValue({
      data: {
        historial: [
          {
            id: 1,
            accion: 'creada',
            accion_etiqueta: 'Solicitud creada',
            created_at: '2026-12-01T10:00:00-05:00',
            resumen: 'Solicitud creada',
          },
          {
            id: 3,
            accion: 'recreador_desasignado',
            accion_etiqueta: 'Recreador desasignado',
            created_at: '2026-12-03T09:00:00-05:00',
            motivo: 'Incapacidad',
            resumen: 'Desasignó a Gabriel. Motivo: Incapacidad. volvió a Por programar con alerta urgente.',
          },
        ],
      },
    })
    render(
      <SolicitudDetailModal
        solicitud={{
          ...solicitud,
          estado: 'pendiente',
          alerta_sin_recreador: true,
          alerta_sin_recreador_motivo: 'Incapacidad',
          recreadores_asignados: [],
        }}
        user={{ is_promotor: true, is_admin: false }}
        onClose={vi.fn()}
      />,
    )
    await waitFor(() => {
      expect(screen.getByTestId('solicitud-timeline')).toHaveTextContent('Solicitud creada')
    })
    expect(screen.getByTestId('solicitud-timeline')).not.toHaveTextContent('Incapacidad')
    expect(screen.getByTestId('solicitud-timeline')).not.toHaveTextContent('alerta urgente')
    expect(screen.queryByText('Recreador desasignado')).toBeNull()
  })

  it('oculta la alerta urgente y el motivo interno al promotor', async () => {
    render(
      <SolicitudDetailModal
        solicitud={{
          ...solicitud,
          estado: 'pendiente',
          alerta_sin_recreador: true,
          alerta_sin_recreador_motivo: 'Incapacidad',
          recreadores_asignados: [],
        }}
        user={{ is_promotor: true, is_admin: false }}
        onClose={vi.fn()}
      />,
    )
    expect(screen.queryByTestId('badge-sin-recreador-urgente')).toBeNull()
    expect(screen.queryByTestId('aviso-alerta-sin-recreador')).toBeNull()
    expect(screen.queryByText(/Incapacidad/)).toBeNull()
  })

  it('muestra la línea de tiempo completa del flujo', async () => {
    render(<SolicitudDetailModal solicitud={solicitud} onClose={() => {}} />)
    expect(screen.getByTestId('solicitud-detail-modal')).toBeTruthy()
    await waitFor(() => {
      expect(screen.getByTestId('solicitud-timeline')).toHaveTextContent('Solicitud creada')
    })
    expect(screen.getByTestId('solicitud-timeline')).toHaveTextContent('Programada')
    expect(api.get).toHaveBeenCalledWith('/solicitudes/22/historial')
  })

  it('muestra etiquetas Deportes y Entre áreas con los campos internos', async () => {
    render(
      <SolicitudDetailModal
        solicitud={{
          ...solicitud,
          empresa: 'Comfenalco · Entre áreas (Deportes) · Coliseo',
          area_solicitante: 'Deportes',
          es_entre_areas: true,
          direccion: 'Coliseo',
          tipo_publico: 'Juvenil',
          asistentes_aprox: 20,
          observaciones: 'Llevar petos',
          contacto: 'Laura Deportes',
        }}
        onClose={() => {}}
      />,
    )
    expect(screen.getByTestId('badge-deportes')).toHaveTextContent('Deportes')
    expect(screen.getByTestId('badge-entre-areas')).toHaveTextContent('Entre áreas')
    expect(screen.getByText('Lugar / escenario')).toBeInTheDocument()
    expect(screen.getByText('Juvenil')).toBeInTheDocument()
    expect(screen.getByText('Contacto en sitio')).toBeInTheDocument()
    expect(screen.getByText('Llevar petos')).toBeInTheDocument()
  })
})
