import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { empresaCoincideBusqueda } from './empresaBusqueda.js'

const clinica = { nombre: 'Clínica Tolima', nit: '890.700.123-4' }

describe('empresaCoincideBusqueda', () => {
  it('encuentra por nombre sin tildes ni mayúsculas', () => {
    assert.equal(empresaCoincideBusqueda(clinica, 'clinica'), true)
    assert.equal(empresaCoincideBusqueda(clinica, 'CLÍNICA'), true)
  })

  it('encuentra por NIT con o sin puntos y guiones', () => {
    assert.equal(empresaCoincideBusqueda(clinica, '890700'), true)
    assert.equal(empresaCoincideBusqueda(clinica, '890.700-1'), true)
    assert.equal(empresaCoincideBusqueda(clinica, '890.700.123-4'), true)
  })
})
