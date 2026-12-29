import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { BadgeFaltanRecreadores, BadgeSinRecreadorUrgente } from './AlertaRecreadorBadges'

describe('badges de alerta y faltantes', () => {
  it('muestra el badge rojo de alerta urgente', () => {
    render(
      <BadgeSinRecreadorUrgente
        user={{ is_admin: true }}
        sol={{
          alerta_sin_recreador: true,
          alerta_sin_recreador_motivo: 'Permiso: cita médica',
        }}
      />,
    )
    const badge = screen.getByTestId('badge-sin-recreador-urgente')
    expect(badge).toHaveTextContent('Sin recreador · Urgente')
    expect(badge.getAttribute('title')).toContain('cita médica')
  })

  it('muestra el badge ámbar de faltantes 2/3', () => {
    render(
      <BadgeFaltanRecreadores
        sol={{
          estado: 'programado',
          cantidad_recreadores: 3,
          recreadores_asignados: [{ id: 1 }, { id: 2 }],
        }}
      />,
    )
    expect(screen.getByTestId('badge-faltan-recreadores')).toHaveTextContent('Falta 1 recreador (2/3)')
  })

  it('oculta la alerta urgente si el usuario no es de Recreación', () => {
    render(
      <BadgeSinRecreadorUrgente
        user={{ is_promotor: true }}
        sol={{
          alerta_sin_recreador: true,
          alerta_sin_recreador_motivo: 'Incapacidad',
        }}
      />,
    )
    expect(screen.queryByTestId('badge-sin-recreador-urgente')).toBeNull()
  })
})
