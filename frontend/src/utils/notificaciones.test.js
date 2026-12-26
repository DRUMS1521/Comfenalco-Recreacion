import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { acentoDeTipo, recortarResumen, tiempoRelativo } from './notificaciones.js'

describe('notificaciones UI helpers', () => {
  it('asigna acento por tipo', () => {
    assert.equal(acentoDeTipo('asignacion'), 'verde')
    assert.equal(acentoDeTipo('cambio_horario'), 'ambar')
    assert.equal(acentoDeTipo('devuelta'), 'coral')
    assert.equal(acentoDeTipo('finalizada'), 'azul')
  })

  it('formatea tiempo relativo en español', () => {
    const ahora = Date.parse('2026-12-25T15:00:00-05:00')
    assert.equal(tiempoRelativo('2026-12-25T14:58:00-05:00', ahora), 'Hace 2 min')
    assert.equal(tiempoRelativo('2026-12-24T15:00:00-05:00', ahora), 'Ayer')
  })

  it('recorta el resumen del toast', () => {
    assert.equal(recortarResumen('corto'), 'corto')
    assert.ok(recortarResumen('x'.repeat(200), 20).endsWith('…'))
  })
})
