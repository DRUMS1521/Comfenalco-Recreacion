import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import DesasignarRecreadorModal from './DesasignarRecreadorModal'
import api from '../services/api'

vi.mock('../services/api', () => ({
  default: {
    post: vi.fn(),
  },
}))

vi.mock('../utils/notify', () => ({
  notify: {
    success: vi.fn(),
    error: vi.fn(),
    apiError: vi.fn(),
  },
}))

const solicitud = {
  id: 91,
  empresa: 'Banco Agrario',
  tipo_servicio: 'Rumba Dorada',
  fecha_evento: '2027-01-20',
  hora_inicio: '09:00',
  hora_fin: '11:00',
  estado: 'programado',
  cantidad_recreadores: 1,
  recreadores_asignados: [{ id: 4, username: 'recre1', full_name: 'Gabriel Vaquiro' }],
}

describe('DesasignarRecreadorModal', () => {
  it('exige motivo y advierte alerta urgente al quitar el último recreador', async () => {
    const user = userEvent.setup()
    render(
      <DesasignarRecreadorModal
        solicitud={solicitud}
        recreador={solicitud.recreadores_asignados[0]}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
      />,
    )

    expect(screen.getByTestId('modal-desasignar-recreador')).toBeTruthy()
    expect(screen.getByText('Gabriel Vaquiro')).toBeTruthy()
    expect(screen.getByTestId('aviso-ultimo-recreador')).toHaveTextContent('Alerta urgente')
    expect(screen.getByRole('button', { name: 'Cancelar' }).className).toContain('bg-[#DC2626]')
    expect(screen.getByTestId('btn-confirmar-desasignacion')).toHaveTextContent('Confirmar desasignación')

    await user.click(screen.getByTestId('btn-confirmar-desasignacion'))
    expect(api.post).not.toHaveBeenCalled()
    expect(screen.getByText('El motivo es obligatorio')).toBeTruthy()

    await user.selectOptions(screen.getByTestId('select-motivo-desasignacion'), 'Otro')
    await user.click(screen.getByTestId('btn-confirmar-desasignacion'))
    expect(api.post).not.toHaveBeenCalled()
    expect(screen.getByText('El detalle es obligatorio cuando el motivo es Otro')).toBeTruthy()
  })

  it('informa cuántos recreadores quedarán si no es el último', () => {
    render(
      <DesasignarRecreadorModal
        solicitud={{
          ...solicitud,
          cantidad_recreadores: 3,
          recreadores_asignados: [
            { id: 4, full_name: 'Gabriel Vaquiro' },
            { id: 5, full_name: 'Andres Garcia' },
          ],
        }}
        recreador={{ id: 4, full_name: 'Gabriel Vaquiro' }}
        onClose={vi.fn()}
      />,
    )
    expect(screen.getByTestId('aviso-quedan-recreadores')).toHaveTextContent('Quedarán 1 recreador')
    expect(screen.getByTestId('aviso-quedan-recreadores')).toHaveTextContent('incompleto')
  })
})
