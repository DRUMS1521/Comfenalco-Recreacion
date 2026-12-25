import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import CotizacionesHub from './CotizacionesHub'

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(() => Promise.resolve({ data: [] })),
    post: vi.fn(),
  },
}))

vi.mock('./CotizacionesView', () => ({
  default: () => <div>Vista de eventos</div>,
}))

vi.mock('./CotizadorTurismoView', () => ({
  default: ({ onVolver }) => (
    <div>
      <button type="button" onClick={onVolver}>volver</button>
      Cotizador turístico
    </div>
  ),
}))

describe('CotizacionesHub', () => {
  it('muestra las dos entradas: eventos y plan turístico', () => {
    render(<CotizacionesHub />)
    expect(screen.getByTestId('cotizar-eventos')).toHaveTextContent('Cotizar eventos')
    expect(screen.getByTestId('cotizar-plan-turistico')).toHaveTextContent('Cotizar plan turístico')
  })

  it('abre el flujo de eventos sin alterar su vista', async () => {
    const user = userEvent.setup()
    render(<CotizacionesHub />)
    await user.click(screen.getByTestId('cotizar-eventos'))
    expect(screen.getByText('Vista de eventos')).toBeTruthy()
  })

  it('oculta el selector grande al entrar al cotizador turístico', async () => {
    const user = userEvent.setup()
    render(<CotizacionesHub />)
    await user.click(screen.getByTestId('cotizar-plan-turistico'))
    expect(screen.getByText('Cotizador turístico')).toBeTruthy()
    expect(screen.queryByTestId('selector-cotizaciones')).toBeNull()
  })
})
