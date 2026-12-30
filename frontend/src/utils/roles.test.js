import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  esCoordinadorDeportes,
  esCotizacionesRecreacion,
  esSolicitanteArea,
  puedeVerCotizaciones,
} from './roles.js'

describe('solicitantes de área', () => {
  it('reconoce los 4 cargos y el flag genérico', () => {
    assert.equal(esSolicitanteArea({ cargo: 'Coordinador de Deportes' }), true)
    assert.equal(esSolicitanteArea({ cargo: 'Turismo' }), true)
    assert.equal(esSolicitanteArea({ cargo: 'Cotizaciones Recreación' }), true)
    assert.equal(esSolicitanteArea({ cargo: 'Escuelas Deportivas' }), true)
    assert.equal(esSolicitanteArea({ is_solicitante_area: true, cargo: 'Área Nueva' }), true)
    assert.equal(esSolicitanteArea({ cargo: 'Promotor Comercial', is_promotor: true }), false)
  })

  it('solo Cotizaciones Recreación ve el módulo de cotizaciones entre los 4 roles', () => {
    assert.equal(puedeVerCotizaciones({ cargo: 'Cotizaciones Recreación' }), true)
    assert.equal(esCotizacionesRecreacion({ cargo: 'Cotizaciones Recreación' }), true)
    assert.equal(puedeVerCotizaciones({ cargo: 'Coordinador de Deportes' }), false)
    assert.equal(puedeVerCotizaciones({ cargo: 'Turismo' }), false)
    assert.equal(puedeVerCotizaciones({ cargo: 'Escuelas Deportivas' }), false)
  })

  it('reconoce solo al Coordinador de Deportes para el formulario entre áreas', () => {
    assert.equal(esCoordinadorDeportes({ cargo: 'Coordinador de Deportes' }), true)
    assert.equal(esCoordinadorDeportes({ cargo: 'Turismo', is_solicitante_area: true }), false)
    assert.equal(esCoordinadorDeportes({ cargo: 'Escuelas Deportivas' }), false)
  })
})
