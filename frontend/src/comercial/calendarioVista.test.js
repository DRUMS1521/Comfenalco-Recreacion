import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  VISTAS_CALENDARIO,
  mostrarPestanasJefeMercadeo,
  vistaInicialCalendario,
} from './calendarioVista.js'

describe('calendario del jefe de mercadeo', () => {
  it('abre por defecto en Día y conserva el orden Día, Semana, Mes', () => {
    assert.equal(vistaInicialCalendario('jefe'), 'dia')
    assert.deepEqual(
      VISTAS_CALENDARIO.map(([, label]) => label),
      ['Día', 'Semana', 'Mes'],
    )
    assert.deepEqual(
      VISTAS_CALENDARIO.map(([key]) => key),
      ['dia', 'semana', 'mes'],
    )
  })

  it('gestor y promotor siguen abriendo en Mes', () => {
    assert.equal(vistaInicialCalendario('gestor'), 'mes')
    assert.equal(vistaInicialCalendario('promotor'), 'mes')
  })

  it('oculta las pestañas internas solo en la ventana de Calendario', () => {
    assert.equal(mostrarPestanasJefeMercadeo('calendario'), false)
    assert.equal(mostrarPestanasJefeMercadeo('resumen'), true)
    assert.equal(mostrarPestanasJefeMercadeo('empresas'), true)
  })
})
