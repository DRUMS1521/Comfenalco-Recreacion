import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  asientosIluminados,
  busesOcupados,
  calcularTotales,
  diferenciaCategorias,
  sumaCategorias,
} from './cotizadorTurismo.js'

describe('cotizador turístico', () => {
  it('calcula buses ocupados cuando el grupo supera 40 puestos', () => {
    assert.equal(busesOcupados(20), 1)
    assert.equal(busesOcupados(40), 1)
    assert.equal(busesOcupados(41), 2)
    assert.equal(busesOcupados(60), 2)
  })

  it('exige que A+B+C+E coincida con el total de personas', () => {
    assert.equal(sumaCategorias({ pax_a: 8, pax_b: 6, pax_c: 4, pax_e: 2 }), 20)
    assert.equal(diferenciaCategorias(20, { pax_a: 8, pax_b: 6, pax_c: 4, pax_e: 2 }), 0)
    assert.equal(diferenciaCategorias(20, { pax_a: 5, pax_b: 5, pax_c: 5, pax_e: 0 }), 5)
  })

  it('ilumina asientos por bus sin permitir selección individual', () => {
    const mapa = asientosIluminados(45, 40)
    assert.equal(mapa.length, 2)
    assert.equal(mapa[0].ocupados, 40)
    assert.equal(mapa[1].ocupados, 5)
  })

  it('calcula subtotales por categoría y seguro de menores de 4 años', () => {
    const tot = calcularTotales(
      { tarifas: { A: 100, B: 200, C: 300, E: 400, seguro_nino: 3700 } },
      { pax_a: 1, pax_b: 1, pax_c: 1, pax_e: 1 },
      2,
    )
    assert.equal(tot.total, 100 + 200 + 300 + 400 + 7400)
  })
})
