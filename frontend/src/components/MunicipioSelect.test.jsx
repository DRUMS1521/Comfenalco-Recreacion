import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import MunicipioSelect from './MunicipioSelect'

describe('MunicipioSelect — lista en portal', () => {
  it('muestra municipios fuera del contenedor recortable y permite elegir uno', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <div style={{ overflow: 'hidden', maxHeight: 60 }}>
        <MunicipioSelect value="" onChange={onChange} />
      </div>,
    )

    await user.click(screen.getByPlaceholderText(/Busca un municipio/))
    const lista = await screen.findByTestId('municipio-sugerencias')
    expect(lista.parentElement).toBe(document.body)
    expect(lista).toHaveStyle({ position: 'fixed' })

    await user.click(screen.getByRole('button', { name: 'Ibagué' }))
    expect(onChange).toHaveBeenCalledWith('Ibagué')
    expect(screen.queryByTestId('municipio-sugerencias')).toBeNull()
  })
})
