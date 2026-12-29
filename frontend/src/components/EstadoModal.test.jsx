import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import EstadoModal from './EstadoModal'

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(() => Promise.resolve({ data: [] })),
  },
}))

const raiz = path.dirname(fileURLToPath(import.meta.url))
const cssEjecutivo = fs.readFileSync(path.join(raiz, '../styles/executive.css'), 'utf8')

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

function destinosVisibles() {
  return screen.getAllByRole('button').filter((boton) => boton.dataset.testid?.startsWith('destino-') && !boton.dataset.testid.endsWith('-actual'))
}

describe('EstadoModal — Cambiar estado', () => {
  it('muestra el estado actual Pendiente y preselecciona Programado', () => {
    renderModal()
    expect(screen.getByRole('heading', { name: 'Cambiar estado' })).toBeTruthy()
    expect(screen.getByTestId('estado-modal-badge').textContent).toBe('SOLICITUD #32')
    expect(screen.getByText('Postobón · Solicitud #32')).toBeTruthy()
    expect(screen.getByTestId('estado-actual-pill').textContent).toBe('Pendiente')
    expect(screen.getByTestId('estado-nuevo-pill').textContent).toBe('Programado')
    expect(screen.getByTestId('destino-programado').className).toMatch(/is-selected/)
    expect(screen.getByTestId('nota-contextual').textContent).toMatch(/horario y recreadores/)
    expect(screen.getByTestId('btn-continuar-destino')).toHaveProperty('disabled', false)
    expect(screen.getByTestId('btn-continuar-destino').textContent).toBe('Continuar a Programado')
    expect(screen.getByTestId('btn-continuar-destino').className).toMatch(/tono-programado/)
  })

  it('no ofrece Pendiente como tarjeta de destino y solo muestra Programado y Por Corregir', () => {
    renderModal()
    expect(screen.queryByTestId('destino-pendiente')).toBeNull()
    expect(screen.queryByText('Pendiente', { selector: '.estado-destino-nombre' })).toBeNull()
    const destinos = destinosVisibles()
    expect(destinos).toHaveLength(2)
    expect(destinos.map((boton) => boton.dataset.testid)).toEqual(['destino-programado', 'destino-por-corregir'])
    expect(screen.getByTestId('destino-programado').textContent).toMatch(/Programado/)
    expect(screen.getByTestId('destino-por-corregir').textContent).toMatch(/Por Corregir/)
    expect(document.querySelector('.estado-destino-grid').className).toMatch(/grid-cols-2/)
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

  it('al elegir Por Corregir usa ámbar en Continuar y Cerrar neutro', async () => {
    const user = userEvent.setup()
    renderModal()
    await user.click(screen.getByTestId('destino-por-corregir'))
    expect(screen.getByTestId('estado-nuevo-pill').textContent).toBe('Por Corregir')
    expect(screen.getByTestId('destino-por-corregir').className).toMatch(/is-selected/)
    expect(screen.getByTestId('destino-por-corregir').className).toMatch(/tono-corregir/)
    expect(screen.getByTestId('nota-contextual').textContent).toBe(
      'Al continuar podrás indicar el motivo para devolver la solicitud.',
    )
    expect(screen.getByTestId('nota-contextual').className).toMatch(/tono-corregir/)
    const continuar = screen.getByTestId('btn-continuar-destino')
    expect(continuar.textContent).toBe('Continuar a Por Corregir')
    expect(continuar.className).toMatch(/tono-corregir/)
    expect(continuar.className).not.toMatch(/#DC2626|#B91C1C|#E11D48/)
    const cerrar = screen.getByTestId('btn-cerrar-destino')
    expect(cerrar.textContent).toBe('Cerrar')
    expect(cerrar.className).toContain('bg-[#F1F5F9]')
    expect(cerrar.className).toContain('border-[#CBD5E1]')
    expect(cerrar.className).toContain('text-[#334155]')
    expect(cerrar.className).not.toContain('bg-[#DC2626]')
    expect(screen.queryByTestId('btn-cancelar-destino')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Cancelar$/ })).toBeNull()
  })

  it('pinta Por Corregir con la paleta naranja/ámbar de la web, no con rojo', () => {
    expect(cssEjecutivo).toMatch(/\.estado-destino-card\.tono-corregir \{\s*background: linear-gradient\(135deg, #F59E0B 0%, #EA580C 100%\);/)
    expect(cssEjecutivo).toMatch(/\.estado-continuar\.tono-corregir \{\s*background: linear-gradient\(135deg, #F59E0B 0%, #EA580C 100%\);/)
    expect(cssEjecutivo).toMatch(/\.estado-pill--corregir \{ background: #FFFBEB; border-color: #FDE68A; color: #B45309; \}/)
    expect(cssEjecutivo).toMatch(/\.estado-nota\.tono-corregir \{\s*background: #FFFBEB;\s*border-color: #FDE68A;\s*color: #92400E;/)
    expect(cssEjecutivo).not.toMatch(/\.estado-destino-card\.tono-corregir \{\s*background: linear-gradient\(135deg, #E11D48/)
    expect(cssEjecutivo).not.toMatch(/\.estado-continuar\.tono-corregir \{\s*background: linear-gradient\(135deg, #E11D48/)
    expect(cssEjecutivo).toMatch(/\.estado-destino-grid \{\s*display: grid;\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/)
  })

  it('si está programada, permite actualizar Programado o devolver a Por Corregir', async () => {
    const user = userEvent.setup()
    renderModal({ ...solicitudPendiente, estado: 'programado', recreadores_asignados: [{ id: 7 }] })
    expect(screen.getByTestId('estado-actual-pill').textContent).toBe('Programado')
    expect(screen.getByTestId('estado-nuevo-pill').textContent).toBe('Elige un destino')
    expect(screen.getByTestId('destino-programado')).toHaveProperty('disabled', false)
    expect(screen.getByTestId('destino-programado-actual').textContent).toBe('ACTUAL')
    expect(screen.getByTestId('destino-por-corregir')).toHaveProperty('disabled', false)
    expect(screen.queryByTestId('destino-pendiente')).toBeNull()
    await user.click(screen.getByTestId('destino-programado'))
    expect(screen.getByTestId('btn-continuar-destino').textContent).toBe('Continuar a Programado')
    await user.click(screen.getByTestId('destino-por-corregir'))
    expect(screen.getByTestId('btn-continuar-destino').textContent).toBe('Continuar a Por Corregir')
  })

  it('si está por corregir, muestra ACTUAL y preselecciona Programado', () => {
    renderModal({ ...solicitudPendiente, estado: 'por corregir' })
    expect(screen.getByTestId('estado-actual-pill').textContent).toBe('Por Corregir')
    expect(screen.getByTestId('estado-nuevo-pill').textContent).toBe('Programado')
    expect(screen.getByTestId('destino-por-corregir')).toHaveProperty('disabled', true)
    expect(screen.getByTestId('destino-por-corregir-actual').textContent).toBe('ACTUAL')
    expect(screen.getByTestId('destino-programado').className).toMatch(/is-selected/)
    expect(screen.queryByTestId('destino-pendiente')).toBeNull()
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
    expect(confirmar.className).toContain('hover:bg-[#B91C1C]')
  })

  it('cierra con Cerrar', async () => {
    const user = userEvent.setup()
    const { onClose } = renderModal()
    const cerrar = screen.getByTestId('btn-cerrar-destino')
    expect(cerrar.textContent).toBe('Cerrar')
    expect(cerrar.className).toContain('bg-[#F1F5F9]')
    expect(cerrar.className).toContain('text-[#334155]')
    expect(cerrar.className).not.toContain('bg-[#DC2626]')
    await user.click(cerrar)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('pide el motivo al continuar hacia Por Corregir y el Volver no es rojo', async () => {
    const user = userEvent.setup()
    renderModal()
    await user.click(screen.getByTestId('destino-por-corregir'))
    await user.click(screen.getByTestId('btn-continuar-destino'))
    expect(screen.getByText('Motivo de la devolución *')).toBeTruthy()
    expect(screen.getByText(/Continuar está deshabilitado hasta que escribas el motivo/)).toBeTruthy()
    const volver = screen.getByRole('button', { name: 'Volver' })
    expect(volver.className).toMatch(/btn-secondary/)
    expect(volver.className).not.toContain('bg-[#DC2626]')
  })
})
