import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { BotonActualizarSolicitudes } from './solicitudesHeaderButtons'

describe('BotonActualizarSolicitudes', () => {
  it('es un botón compacto accesible sin texto visible', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    render(<BotonActualizarSolicitudes onClick={onClick} />)

    const boton = screen.getByRole('button', { name: /actualizar/i })
    expect(boton).toHaveAttribute('aria-label', 'Actualizar')
    expect(boton).toHaveAttribute('title', 'Actualizar')
    expect(boton).not.toHaveTextContent('Actualizar')
    expect(boton.className).toMatch(/bg-\[#D97706\]/)
    expect(boton.className).toMatch(/hover:bg-\[#B45309\]/)
    expect(boton.querySelector('.animate-spin')).toBeNull()

    await user.click(boton)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('gira el ícono cuando loading es verdadero', () => {
    render(<BotonActualizarSolicitudes onClick={() => {}} loading />)
    const boton = screen.getByRole('button', { name: /actualizar/i })
    expect(boton).toHaveAttribute('aria-busy', 'true')
    expect(boton.querySelector('.animate-spin')).toBeTruthy()
  })
})
