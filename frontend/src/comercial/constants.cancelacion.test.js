import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { etiquetaEstado, puedeCancelarSolicitud } from './constants.js'

describe('cancelación de solicitudes', () => {
  it('permite cancelar pendiente, programado y por corregir', () => {
    assert.equal(puedeCancelarSolicitud({ estado: 'pendiente' }), true)
    assert.equal(puedeCancelarSolicitud({ estado: 'programado' }), true)
    assert.equal(puedeCancelarSolicitud({ estado: 'por corregir' }), true)
    assert.equal(puedeCancelarSolicitud({ estado: 'devuelta por recreacion' }), true)
  })

  it('bloquea estados finales, validación y circuitos pendientes', () => {
    assert.equal(puedeCancelarSolicitud({ estado: 'finalizado' }), false)
    assert.equal(puedeCancelarSolicitud({ estado: 'eliminado' }), false)
    assert.equal(puedeCancelarSolicitud({ estado: 'cancelado' }), false)
    assert.equal(puedeCancelarSolicitud({ estado: 'en validacion comercial' }), false)
    assert.equal(puedeCancelarSolicitud({ estado: 'cancelacion por aprobar' }), false)
    assert.equal(puedeCancelarSolicitud({ estado: 'reprogramacion por aprobar' }), false)
    assert.equal(puedeCancelarSolicitud({ estado: 'en reprogramacion comercial' }), false)
  })

  it('muestra las etiquetas visibles de cancelación', () => {
    assert.equal(etiquetaEstado('cancelacion por aprobar'), 'Cancelación por aprobar')
    assert.equal(etiquetaEstado('cancelado'), 'Cancelada')
    assert.equal(etiquetaEstado('pendiente'), 'Por programar')
  })
})
