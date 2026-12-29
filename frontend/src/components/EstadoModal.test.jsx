import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import EstadoModal from './EstadoModal'

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(() => Promise.resolve({ data: [] })),
  },
}))

const solicitudPendiente = {
  id: 32,
  empresa: 'Postobón - NIT 890.123.456-7',
  estado: 'pendiente',
  fecha_evento: '2026-12-28',
  hora_inicio: '08:00',
  hora_fin: '12:00',
  cantidad_recreadores: 1,
  recreadores_asignados: [],
}

function renderModal(solicitud = solicitudPendiente) {
  const onClose = vi.fn()
  const onConfirm = vi.fn()
  render(<EstadoModal solicitud={solicitud} onClose={onClose} onConfirm={onConfirm} />)
  return { onClose, onConfirm }
}

describe('EstadoModal — Cambiar estado', () => {
  it('muestra el estado actual y pide un destino', () => {
    renderModal()
    expect(screen.getByRole('heading', { name: 'Cambiar estado' })).toBeTruthy()
    expect(screen.getByTestId('estado-modal-badge').textContent).toBe('SOLICITUD #32')
    expect(screen.getByText('Postobón · Solicitud #32')).toBeTruthy()
    expect(screen.getByTestId('estado-actual-pill').textContent).toBe('Pendiente')
    expect(screen.getByTestId('estado-nuevo-pill').textContent).toBe('Elige un destino')
    expect(screen.getByTestId('nota-contextual').textContent).toMatch(/destino distinto/)
    expect(screen.getByTestId('nota-contextual').className).toMatch(/tono-neutro/)
    expect(screen.getByTestId('btn-continuar-destino')).toHaveProperty('disabled', true)
    expect(screen.getByTestId('btn-continuar-destino').textContent).toBe('Continuar')
    expect(screen.getByTestId('btn-continuar-destino').className).not.toMatch(/tono-/)
  })

  it('actualiza la transición Actual → Nuevo al elegir Programado', async () => {
    const user = userEvent.setup()
    renderModal()
    await user.click(screen.getByTestId('destino-programado'))
    expect(screen.getByTestId('estado-actual-pill').textContent).toBe('Pendiente')
    expect(screen.getByTestId('estado-nuevo-pill').textContent).toBe('Programado')
    expect(screen.getByTestId('destino-programado').className).toMatch(/is-selected/)
    expect(screen.getByTestId('destino-programado').className).toMatch(/tono-programado/)
    expect(screen.getByTestId('nota-contextual').textContent).toBe(
      'Al continuar podrás confirmar o ajustar horario y recreadores.',
    )
    expect(screen.getByTestId('nota-contextual').className).toMatch(/tono-programado/)
    expect(screen.getByTestId('btn-continuar-destino')).toHaveProperty('disabled', false)
    expect(screen.getByTestId('btn-continuar-destino').textContent).toBe('Continuar a Programado')
    expect(screen.getByTestId('btn-continuar-destino').className).toMatch(/tono-programado/)
  })

  it('muestra la nota de Por Corregir y habilita Continuar', async () => {
    const user = userEvent.setup()
    renderModal()
    await user.click(screen.getByTestId('destino-por-corregir'))
    expect(screen.getByTestId('estado-nuevo-pill').textContent).toBe('Por Corregir')
    expect(screen.getByTestId('destino-por-corregir').className).toMatch(/is-selected/)
    expect(screen.getByTestId('nota-contextual').textContent).toBe(
      'Al continuar podrás indicar el motivo para devolver la solicitud.',
    )
    expect(screen.getByTestId('nota-contextual').className).toMatch(/tono-corregir/)
    expect(screen.getByTestId('btn-continuar-destino').textContent).toBe('Continuar a Por Corregir')
    expect(screen.getByTestId('btn-continuar-destino').className).toMatch(/tono-corregir/)
  })

  it('deja el estado actual atenuado y no lo ofrece como destino engañoso', () => {
    renderModal()
    const actual = screen.getByTestId('destino-pendiente')
    expect(actual).toHaveProperty('disabled', true)
    expect(actual.className).toMatch(/is-actual/)
    expect(actual.className).toMatch(/tono-pendiente/)
    expect(screen.getByTestId('destino-pendiente-actual').textContent).toBe('ACTUAL')
    expect(screen.getByTestId('destino-programado').className).toMatch(/tono-programado/)
    expect(screen.getByTestId('destino-por-corregir').className).toMatch(/tono-corregir/)
    expect(screen.getByTestId('destino-pendiente').textContent).toMatch(/Pendiente/)
    expect(screen.getByTestId('destino-programado').textContent).toMatch(/Programado/)
    expect(screen.getByTestId('destino-por-corregir').textContent).toMatch(/Por Corregir/)
  })

  it('muestra empresa y actividad en el subtítulo cuando existen', () => {
    renderModal({ ...solicitudPendiente, tipo_servicio: 'Recreación dirigida' })
    expect(screen.getByText('Postobón · Recreación dirigida')).toBeTruthy()
  })

  it('separa Cancelar solicitud y no cancela con un solo clic', async () => {
    const user = userEvent.setup()
    const { onConfirm } = renderModal()
    const boton = screen.getByTestId('btn-eliminar-solicitud')
    expect(boton.textContent).toMatch(/Cancelar solicitud/)
    expect(boton.textContent).not.toMatch(/Eliminar solicitud/)
    expect(screen.queryByText('Eliminar solicitud')).toBeNull()
    expect(screen.queryByTestId('destino-eliminado')).toBeNull()
    await user.click(boton)
    expect(onConfirm).not.toHaveBeenCalled()
    expect(screen.getByText('¿Cancelar solicitud?')).toBeTruthy()
    expect(screen.getByText('Cancelar solicitud')).toBeTruthy()
    const confirmar = screen.getByTestId('btn-confirmar-cancelacion')
    expect(confirmar.textContent).toBe('Confirmar cancelación')
    expect(confirmar.className).toContain('bg-[#DC2626]')
    expect(confirmar.className).toContain('text-white')
  })

  it('cierra con Cancelar', async () => {
    const user = userEvent.setup()
    const { onClose } = renderModal()
    const cancelar = screen.getByTestId('btn-cancelar-destino')
    expect(cancelar.className).toContain('bg-[#DC2626]')
    expect(cancelar.className).toContain('text-white')
    expect(cancelar.className).not.toContain('bg-white')
    await user.click(cancelar)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('pide el motivo al continuar hacia Por Corregir', async () => {
    const user = userEvent.setup()
    renderModal()
    await user.click(screen.getByTestId('destino-por-corregir'))
    await user.click(screen.getByTestId('btn-continuar-destino'))
    expect(screen.getByText('Motivo de la devolución *')).toBeTruthy()
    expect(screen.getByText(/Continuar está deshabilitado hasta que escribas el motivo/)).toBeTruthy()
  })
})
