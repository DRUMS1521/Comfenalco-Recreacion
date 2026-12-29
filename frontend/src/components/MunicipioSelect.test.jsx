import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import MunicipioSelect from './MunicipioSelect'

describe('MunicipioSelect — lista en flujo', () => {
  it('muestra municipios dentro del campo, con scroll interno, y permite elegir uno', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<MunicipioSelect value="" onChange={onChange} />)

    await user.click(screen.getByPlaceholderText(/Busca un municipio/))
    const lista = await screen.findByTestId('municipio-sugerencias')
    const caja = screen.getByTestId('municipio-select')
    expect(caja.contains(lista)).toBe(true)
    expect(lista.className).toContain('max-h-48')
    expect(lista.className).toContain('overflow-y-auto')
    expect(lista.className).not.toContain('absolute')
    expect(lista.className).not.toContain('fixed')

    await user.click(screen.getByRole('button', { name: 'Ibagué' }))
    expect(onChange).toHaveBeenCalledWith('Ibagué')
    expect(screen.queryByTestId('municipio-sugerencias')).toBeNull()
  })
})
