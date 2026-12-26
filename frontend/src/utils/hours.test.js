import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  acumularHorasSemana,
  cabeceraDiariaVisible,
  calcHours,
  contenidoCeldaVacia,
  dailyBarPct,
  dailyHoursTone,
  formatHours,
  heatmapTone,
  horasDelDia,
  horasSolicitud,
  idsRecreadoresAsignados,
  textoExcesoDiario,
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

  it('prioriza la jornada del recreador y cae al horario del evento', () => {
    assert.equal(horasSolicitud({
      hora_inicio: '08:00',
      hora_fin: '12:00',
      hora_inicio_recreador: '09:00',
      hora_fin_recreador: '12:00',
    }), 3)
    assert.equal(horasSolicitud({
      hora_inicio: '08:00',
      hora_fin: '10:00',
    }), 2)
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

  it('acumula con la jornada operativa del recreador cuando se inyecta el cálculo', () => {
    const programadas = [
      {
        id: 1,
        fecha_evento: '2026-12-21',
        hora_inicio: '08:00',
        hora_fin: '12:00',
        hora_inicio_recreador: '09:00',
        hora_fin_recreador: '12:00',
        recreador_id: 1,
      },
    ]
    const horasDe = (s) => {
      const inicio = (s.hora_inicio_recreador || '').trim() || s.hora_inicio
      const fin = (s.hora_fin_recreador || '').trim() || s.hora_fin
      return calcHours(inicio, fin)
    }
    const { horasPorRecreador, horasPorRecreadorDia } = acumularHorasSemana(programadas, horasDe)
    assert.equal(horasPorRecreadorDia[1]['2026-12-21'], 3)
    assert.equal(horasPorRecreador[1], 3)
    assert.equal(horasDelDia(programadas, horasDe), 3)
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

describe('heatmap L-D por intensidad', () => {
  it('cubre los umbrales 0, <=4, <=8, <=10 y >10', () => {
    assert.equal(heatmapTone(0), 'empty')
    assert.equal(heatmapTone(0.5), 'low')
    assert.equal(heatmapTone(4), 'low')
    assert.equal(heatmapTone(4.1), 'mid')
    assert.equal(heatmapTone(8), 'mid')
    assert.equal(heatmapTone(8.1), 'long')
    assert.equal(heatmapTone(10), 'long')
    assert.equal(heatmapTone(10.1), 'overload')
    assert.equal(heatmapTone(11), 'overload')
  })
})

describe('cabecera compacta de celda diaria', () => {
  it('muestra de 8 h hasta la jornada y el exceso después', () => {
    assert.equal(textoExcesoDiario(2), 'de 8 h')
    assert.equal(textoExcesoDiario(8), 'de 8 h')
    assert.equal(textoExcesoDiario(9), '+1 h extra')
    assert.equal(textoExcesoDiario(11), '+3 h extra')
    assert.equal(textoExcesoDiario(8.5), '+0.5 h extra')
  })

  it('la mini-barra se mide contra 8 h y no pasa de 100 %', () => {
    assert.equal(dailyBarPct(0), 0)
    assert.equal(dailyBarPct(4), 50)
    assert.equal(dailyBarPct(8), 100)
    assert.equal(dailyBarPct(11), 100)
  })

  it('las celdas vacías no renderizan cabecera ni texto', () => {
    assert.equal(cabeceraDiariaVisible(0), false)
    assert.equal(cabeceraDiariaVisible(1), true)
    assert.equal(contenidoCeldaVacia(), '')
    assert.equal(contenidoCeldaVacia().includes('0 h'), false)
    assert.equal(contenidoCeldaVacia().includes('Disponible'), false)
  })
})
