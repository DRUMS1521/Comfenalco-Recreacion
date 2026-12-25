import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  aplicarClicDia,
  atajoEsteMes,
  atajoHoy,
  atajoUltimos7,
  celdasMes,
  diaEnRango,
  etiquetaRango,
  ordenarRango,
} from './rangoFechas.js'

describe('selección de rango en el calendario de historial', () => {
  it('el primer clic deja un día puntual listo para el segundo', () => {
    const uno = aplicarClicDia({ desde: '', hasta: '', esperandoSegundo: false }, '2026-12-21')
    assert.deepEqual(uno, { desde: '2026-12-21', hasta: '2026-12-21', esperandoSegundo: true })
  })

  it('el segundo clic arma el rango y invierte si la fecha es anterior', () => {
    const base = { desde: '2026-12-21', hasta: '2026-12-21', esperandoSegundo: true }
    assert.deepEqual(aplicarClicDia(base, '2026-12-25'), {
      desde: '2026-12-21', hasta: '2026-12-25', esperandoSegundo: false,
    })
    assert.deepEqual(aplicarClicDia(base, '2026-12-18'), {
      desde: '2026-12-18', hasta: '2026-12-21', esperandoSegundo: false,
    })
  })

  it('un tercer clic reinicia en un día puntual', () => {
    const rango = { desde: '2026-12-18', hasta: '2026-12-21', esperandoSegundo: false }
    assert.deepEqual(aplicarClicDia(rango, '2026-12-30'), {
      desde: '2026-12-30', hasta: '2026-12-30', esperandoSegundo: true,
    })
  })

  it('ordena, etiqueta y marca los días del rango', () => {
    assert.deepEqual(ordenarRango('2026-12-25', '2026-12-21'), {
      desde: '2026-12-21', hasta: '2026-12-25',
    })
    assert.equal(etiquetaRango('2026-12-21', '2026-12-21'), '2026-12-21')
    assert.equal(etiquetaRango('2026-12-21', '2026-12-25'), '2026-12-21 – 2026-12-25')
    assert.equal(diaEnRango('2026-12-23', '2026-12-21', '2026-12-25'), true)
    assert.equal(diaEnRango('2026-12-20', '2026-12-21', '2026-12-25'), false)
  })

  it('atajos de hoy, últimos 7 días y este mes', () => {
    assert.deepEqual(atajoHoy('2026-12-25'), { desde: '2026-12-25', hasta: '2026-12-25' })
    assert.deepEqual(atajoUltimos7('2026-12-25'), { desde: '2026-12-19', hasta: '2026-12-25' })
    assert.deepEqual(atajoEsteMes('2026-12-25'), { desde: '2026-12-01', hasta: '2026-12-31' })
  })

  it('arma el mes empezando en lunes', () => {
    const celdas = celdasMes(2026, 11)
    assert.equal(celdas[0], null)
    assert.equal(celdas[1], '2026-12-01')
    assert.equal(celdas.filter(Boolean).length, 31)
  })
})
