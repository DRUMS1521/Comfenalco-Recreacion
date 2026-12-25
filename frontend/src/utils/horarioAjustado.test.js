import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  horarioRecreador,
  jornadaRecreadorAjustada,
  sumarMinutos,
  textoJornadaOperativa,
} from './horarioAjustado.js'

describe('horario operativo del recreador', () => {
  it('hereda el horario del evento cuando no hay ajuste', () => {
    const sol = { hora_inicio: '09:00', hora_fin: '11:00' }
    assert.deepEqual(horarioRecreador(sol), { inicio: '09:00', fin: '11:00' })
    assert.equal(jornadaRecreadorAjustada(sol), false)
    assert.equal(textoJornadaOperativa(sol), '')
  })

  it('usa la jornada del recreador cuando difiere del evento', () => {
    const sol = {
      hora_inicio: '09:00',
      hora_fin: '11:00',
      hora_inicio_recreador: '09:00',
      hora_fin_recreador: '12:30',
    }
    assert.equal(jornadaRecreadorAjustada(sol), true)
    assert.match(textoJornadaOperativa(sol), /Recreador: 9:00 AM–12:30 PM/)
    assert.match(textoJornadaOperativa(sol), /3\.5 h/)
  })

  it('suma minutos para los chips rápidos', () => {
    assert.equal(sumarMinutos('11:00', 90), '12:30')
    assert.equal(sumarMinutos('11:00', -30), '10:30')
  })
})
