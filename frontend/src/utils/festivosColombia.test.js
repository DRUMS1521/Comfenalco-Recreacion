import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  domingoPascua,
  esFestivoColombia,
  festivosColombia,
  nombreFestivo,
  ymd,
} from './festivosColombia.js'
import { generarFechasRecurrencia } from './recurrenciaMasiva.js'

describe('festivos de Colombia', () => {
  it('calcula Pascua 2026 y 2027', () => {
    assert.equal(ymd(domingoPascua(2026)), '2026-04-05')
    assert.equal(ymd(domingoPascua(2027)), '2027-03-28')
  })

  it('incluye fijos, Ley Emiliani y Semana Santa', () => {
    const mapa = festivosColombia(2026)
    assert.equal(mapa['2026-01-01'], 'Año Nuevo')
    assert.equal(mapa['2026-01-12'], 'Día de los Reyes Magos')
    assert.equal(mapa['2026-04-02'], 'Jueves Santo')
    assert.equal(mapa['2026-04-03'], 'Viernes Santo')
    assert.equal(mapa['2026-05-18'], 'Ascensión del Señor')
    assert.equal(mapa['2026-07-20'], 'Día de la Independencia')
    assert.equal(mapa['2026-11-16'], 'Independencia de Cartagena')
    assert.equal(mapa['2026-07-13'], undefined)
    assert.equal(nombreFestivo('2026-12-25'), 'Navidad')
    assert.equal(esFestivoColombia('2026-01-13'), false)
  })
})

describe('generador de recurrencia', () => {
  it('genera miércoles semanales y omite festivos', () => {
    const { fechas, festivosOmitidos } = generarFechasRecurrencia({
      desde: '2026-01-05',
      hasta: '2026-01-26',
      frecuencia: 'semanal',
      diasSemana: [1],
      omitirFestivos: true,
      hoy: '2026-01-01',
    })
    assert.deepEqual(fechas, ['2026-01-05', '2026-01-19', '2026-01-26'])
    assert.deepEqual(festivosOmitidos, ['2026-01-12'])
  })

  it('permite conservar un festivo si no se omiten', () => {
    const { fechas } = generarFechasRecurrencia({
      desde: '2026-04-01',
      hasta: '2026-04-03',
      frecuencia: 'semanal',
      diasSemana: [3, 4, 5],
      omitirFestivos: false,
      hoy: '2026-03-01',
    })
    assert.ok(fechas.includes('2026-04-02'))
    assert.ok(fechas.includes('2026-04-03'))
  })
})
