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

function mockAncla({ top = 210, height = 44, left = 48, width = 520 } = {}) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function mockRect() {
    if (this.getAttribute?.('data-testid') === 'empresa-autocomplete') {
      return {
        top,
        bottom: top + height,
        left,
        right: left + width,
        width,
        height,
        x: left,
        y: top,
        toJSON() { return {} },
      }
    }
    return {
      top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON() { return {} },
    }
  })
}

describe('EmpresaAutocomplete — lista en portal', () => {
  beforeEach(() => {
    api.get.mockReset()
    api.get.mockResolvedValue({ data: empresas })
    window.innerWidth = 1440
    window.innerHeight = 900
    mockAncla()
  })

  it('renderiza las sugerencias fuera del contenedor del campo y permite elegir la primera', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const onSelect = vi.fn()
    render(
      <div style={{ overflow: 'hidden', maxHeight: 80 }}>
        <EmpresaAutocomplete value="" onChange={onChange} onSelect={onSelect} />
      </div>,
    )

    await user.click(screen.getByPlaceholderText(/Buscar empresa/))
    const lista = await screen.findByTestId('empresa-sugerencias')

    expect(lista.parentElement).toBe(document.body)
    expect(lista).toHaveAttribute('data-dropdown-portal')
    expect(lista).toHaveStyle({ position: 'fixed' })
    expect(lista.closest('[style*="overflow: hidden"]')).toBeNull()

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

  it('sigue el ancla con posición fija al abrir en un viewport de celular', async () => {
    window.innerWidth = 390
    window.innerHeight = 844
    mockAncla({ top: 248, height: 42, left: 20, width: 350 })
    const user = userEvent.setup()
    render(<EmpresaAutocomplete value="" onChange={vi.fn()} onSelect={vi.fn()} />)

    await user.click(screen.getByPlaceholderText(/Buscar empresa/))
    const lista = await screen.findByTestId('empresa-sugerencias')
    expect(lista).toHaveStyle({ position: 'fixed', left: '20px', width: '350px' })
    expect(Number.parseFloat(lista.style.maxHeight)).toBeGreaterThan(100)
    expect(screen.getByRole('button', { name: /Clínica Tolima/ })).toBeVisible()
  })
})
