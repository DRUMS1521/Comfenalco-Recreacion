import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import EnlaceExternoBadge from './EnlaceExternoBadge'
import { etiquetaEnlaceExterno, horaFinMayor } from '../utils/enlacePublico'

describe('EnlaceExternoBadge', () => {
  it('muestra el área de quien diligenció el enlace', () => {
    render(
      <EnlaceExternoBadge
        solicitud={{
          origen_publico: true,
          solicitante_externo_area: 'Talento Humano',
          solicitante_externo_nombre: 'Laura Méndez',
        }}
      />,
    )
    expect(screen.getByTestId('badge-enlace-externo')).toHaveTextContent('Enlace externo · Talento Humano')
  })

  it('no renderiza nada si la solicitud no viene de un enlace', () => {
    const { container } = render(<EnlaceExternoBadge solicitud={{ origen_publico: false }} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('utilidades de enlace público', () => {
  it('arma la etiqueta con el área', () => {
    expect(etiquetaEnlaceExterno({ origen_publico: true, solicitante_externo_area: 'Bienestar' }))
      .toBe('Enlace externo · Bienestar')
  })

  it('valida que la hora de fin sea mayor', () => {
    expect(horaFinMayor('09:00', '11:00')).toBe(true)
    expect(horaFinMayor('11:00', '09:00')).toBe(false)
  })
})
