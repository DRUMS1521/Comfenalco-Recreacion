import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  acumularHorasSemana,
  calcHours,
  dailyHoursTone,
  formatHours,
  horasDelDia,
  idsRecreadoresAsignados,
} from './hours.js'

describe('horas diarias por recreador', () => {
  it('usa la misma duración que el acumulado semanal, con mínimo de 1 h', () => {
    assert.equal(calcHours('08:00', '10:00'), 2)
    assert.equal(calcHours('08:00', '08:30'), 1)
    assert.equal(calcHours('08:00', '14:30'), 6.5)
    assert.equal(horasDelDia([
      { hora_inicio: '08:00', hora_fin: '10:00' },
      { hora_inicio: '14:00', hora_fin: '16:30' },
    ]), 4.5)
  })

  it('formatea enteros sin decimal y medios con un decimal', () => {
    assert.equal(formatHours(2), '2')
    assert.equal(formatHours(6.5), '6.5')
    assert.equal(formatHours(0), '0')
  })

  it('asigna cada evento a todos los recreadores de la solicitud', () => {
    assert.deepEqual(
      idsRecreadoresAsignados({
        recreador_id: 9,
        recreadores_asignados: [{ id: 1 }, { id: 2 }],
      }),
      [1, 2],
    )
    assert.deepEqual(idsRecreadoresAsignados({ recreador_id: 7 }), [7])
    assert.deepEqual(idsRecreadoresAsignados({}), [])
  })

  it('la suma de horas diarias coincide con el total semanal de la fila', () => {
    const programadas = [
      {
        id: 1,
        fecha_evento: '2026-12-21',
        hora_inicio: '08:00',
        hora_fin: '10:00',
        recreador_id: 1,
      },
      {
        id: 2,
        fecha_evento: '2026-12-21',
        hora_inicio: '14:00',
        hora_fin: '16:30',
        recreador_id: 1,
      },
      {
        id: 3,
        fecha_evento: '2026-12-22',
        hora_inicio: '08:00',
        hora_fin: '17:00',
        recreadores_asignados: [{ id: 1 }, { id: 2 }],
      },
      {
        id: 4,
        fecha_evento: '2026-12-23',
        hora_inicio: '09:00',
        hora_fin: '12:00',
        recreador_id: 2,
      },
    ]

    const { byRecreadorDay, horasPorRecreador, horasPorRecreadorDia } =
      acumularHorasSemana(programadas)

    assert.equal(horasPorRecreadorDia[1]['2026-12-21'], 4.5)
    assert.equal(horasPorRecreadorDia[1]['2026-12-22'], 9)
    assert.equal(horasPorRecreador[1], 13.5)
    assert.equal(
      Object.values(horasPorRecreadorDia[1]).reduce((a, b) => a + b, 0),
      horasPorRecreador[1],
    )

    assert.equal(horasPorRecreadorDia[2]['2026-12-22'], 9)
    assert.equal(horasPorRecreadorDia[2]['2026-12-23'], 3)
    assert.equal(horasPorRecreador[2], 12)
    assert.equal(
      Object.values(horasPorRecreadorDia[2]).reduce((a, b) => a + b, 0),
      horasPorRecreador[2],
    )

    assert.equal(byRecreadorDay[1]['2026-12-21'].length, 2)
    assert.equal(horasDelDia(byRecreadorDay[1]['2026-12-21']), horasPorRecreadorDia[1]['2026-12-21'])
  })
})

describe('umbrales de color de jornada diaria', () => {
  it('hasta 8 h es tono regular', () => {
    assert.equal(dailyHoursTone(0), 'ok')
    assert.equal(dailyHoursTone(2), 'ok')
    assert.equal(dailyHoursTone(8), 'ok')
  })

  it('más de 8 h hasta 10 h es jornada larga', () => {
    assert.equal(dailyHoursTone(8.1), 'long')
    assert.equal(dailyHoursTone(9), 'long')
    assert.equal(dailyHoursTone(10), 'long')
  })

  it('más de 10 h es sobrecarga diaria', () => {
    assert.equal(dailyHoursTone(10.1), 'overload')
    assert.equal(dailyHoursTone(12), 'overload')
  })
})
