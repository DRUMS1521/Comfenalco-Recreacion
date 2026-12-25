import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { nombreEmpresaSinNit } from './empresa.js'

describe('nombreEmpresaSinNit', () => {
  it('quita NIT con guion y dígito de verificación', () => {
    assert.equal(
      nombreEmpresaSinNit('Empresa Salud Total Eps - Nit 800130907-4'),
      'Empresa Salud Total Eps',
    )
  })

  it('quita NIT con dos puntos, puntos en el número y dígito de verificación', () => {
    assert.equal(
      nombreEmpresaSinNit('Empresa Salud Total Eps - NIT: 800.130.907-4'),
      'Empresa Salud Total Eps',
    )
  })

  it('quita NIT entre paréntesis', () => {
    assert.equal(
      nombreEmpresaSinNit('Alcaldía Municipal (NIT 890700654-1)'),
      'Alcaldía Municipal',
    )
  })

  it('quita NIT al final sin guion', () => {
    assert.equal(
      nombreEmpresaSinNit('Clínica Tolima NIT 890.700.123'),
      'Clínica Tolima',
    )
  })

  it('limpia sufijos truncados sin número', () => {
    assert.equal(nombreEmpresaSinNit('Empresa Salud Total Eps - N'), 'Empresa Salud Total Eps')
    assert.equal(nombreEmpresaSinNit('Empresa X - NIT'), 'Empresa X')
    assert.equal(nombreEmpresaSinNit('Empresa X - Nit:'), 'Empresa X')
  })

  it('acepta mayúsculas y minúsculas en la etiqueta NIT', () => {
    assert.equal(nombreEmpresaSinNit('Grupo Andino - nit 900111222-3'), 'Grupo Andino')
    assert.equal(nombreEmpresaSinNit('Grupo Andino - NIT 900111222-3'), 'Grupo Andino')
    assert.equal(nombreEmpresaSinNit('Grupo Andino (nit: 900.111.222-3)'), 'Grupo Andino')
  })

  it('no altera nombres normales sin NIT', () => {
    assert.equal(nombreEmpresaSinNit('Grupo Keralty'), 'Grupo Keralty')
    assert.equal(nombreEmpresaSinNit('Hotel Gold Plaza'), 'Hotel Gold Plaza')
    assert.equal(nombreEmpresaSinNit('E'), 'E')
    assert.equal(nombreEmpresaSinNit('Alcaldia Municipal De Cajamarca'), 'Alcaldia Municipal De Cajamarca')
  })

  it('tolera valores vacíos', () => {
    assert.equal(nombreEmpresaSinNit(''), '')
    assert.equal(nombreEmpresaSinNit(null), '')
    assert.equal(nombreEmpresaSinNit(undefined), '')
  })
})
