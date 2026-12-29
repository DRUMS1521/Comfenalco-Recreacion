import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../services/api'
import EmpresaAutocomplete from './EmpresaAutocomplete'

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
  },
}))

vi.mock('../hooks/useAuth', () => ({
  default: () => ({
    user: { is_admin: true, cargo: 'Secretaria de Recreación' },
  }),
}))

const empresas = [
  { id: 1, nombre: 'Hotel Estelar Altamira', nit: '830.045.678-9', municipio: 'Ibagué', sucursales_activas_count: 0 },
  { id: 2, nombre: 'Clínica Tolima', nit: '890.700.123-4', municipio: 'Ibagué', sucursales_activas_count: 1 },
  { id: 3, nombre: 'Alkosto Ibagué', nit: '890.900.943-1', municipio: 'Ibagué', sucursales_activas_count: 1 },
]

describe('EmpresaAutocomplete — lista en flujo', () => {
  beforeEach(() => {
    api.get.mockReset()
    api.get.mockResolvedValue({ data: empresas })
  })

  it('renderiza las sugerencias dentro del campo, con scroll interno, y permite elegir la primera', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const onSelect = vi.fn()
    render(<EmpresaAutocomplete value="" onChange={onChange} onSelect={onSelect} />)

    await user.click(screen.getByPlaceholderText(/Buscar empresa/))
    const lista = await screen.findByTestId('empresa-sugerencias')
    const caja = screen.getByTestId('empresa-autocomplete')

    expect(caja.contains(lista)).toBe(true)
    expect(lista.parentElement).not.toBe(document.body)
    expect(lista.className).toContain('max-h-56')
    expect(lista.className).toContain('overflow-y-auto')
    expect(lista.className).not.toContain('absolute')
    expect(lista.className).not.toContain('fixed')

    const primera = await screen.findByRole('button', { name: /Hotel Estelar Altamira/ })
    expect(primera).toBeVisible()
    await user.click(primera)

    await waitFor(() => {
      expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }))
    })
    expect(onChange).toHaveBeenCalledWith('Hotel Estelar Altamira')
    expect(screen.queryByTestId('empresa-sugerencias')).toBeNull()

    await user.click(screen.getByPlaceholderText(/Buscar empresa/))
    expect(await screen.findByTestId('empresa-sugerencias')).toBeInTheDocument()
  })

  it('cierra al hacer clic fuera y no se cierra al pulsar una opción', async () => {
    const user = userEvent.setup()
    render(
      <div>
        <EmpresaAutocomplete value="" onChange={vi.fn()} onSelect={vi.fn()} />
        <button type="button">Fuera</button>
      </div>,
    )

    await user.click(screen.getByPlaceholderText(/Buscar empresa/))
    expect(await screen.findByTestId('empresa-sugerencias')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Fuera' }))
    expect(screen.queryByTestId('empresa-sugerencias')).toBeNull()
  })
})
