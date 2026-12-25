import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  agruparFranjas,
  coberturaRecreadores,
  esFranjaManana,
  estadoVisualEvento,
  etiquetaDiaLarga,
  formatDuracion,
  horasProgramadas,
  listaRecreadores,
  lunesDe,
  proximoDiaConEventos,
  semanaDe,
  ymdLocal,
} from './calendarioDia.js'

describe('vista Día del calendario', () => {
  it('arma la semana de lunes a domingo y etiqueta el día en español', () => {
    const jueves = new Date(2026, 11, 24)
    assert.equal(ymdLocal(lunesDe(jueves)), '2026-12-21')
    assert.deepEqual(semanaDe(jueves).map(ymdLocal), [
      '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24',
      '2026-12-25', '2026-12-26', '2026-12-27',
    ])
    assert.equal(etiquetaDiaLarga(jueves), 'Jueves 24 de diciembre')
  })

  it('separa mañana y tarde por la hora de inicio', () => {
    assert.equal(esFranjaManana('08:00'), true)
    assert.equal(esFranjaManana('11:59'), true)
    assert.equal(esFranjaManana('12:00'), false)
    const { manana, tarde } = agruparFranjas([
      { id: 2, hora_inicio: '14:00' },
      { id: 1, hora_inicio: '08:00' },
      { id: 3, hora_inicio: '16:30' },
    ])
    assert.deepEqual(manana.map((e) => e.id), [1])
    assert.deepEqual(tarde.map((e) => e.id), [2, 3])
  })

  it('destaca recreadores con nombre completo y cobertura incompleta', () => {
    const dos = coberturaRecreadores({
      cantidad_recreadores: 2,
      recreadores_asignados: [
        { id: 1, full_name: 'Laura Gómez' },
        { id: 2, full_name: 'Carlos Méndez' },
      ],
    })
    assert.equal(dos.completa, true)
    assert.equal(dos.etiqueta, 'Recreadores (2/2)')
    assert.deepEqual(dos.recreadores.map((r) => r.nombre), ['Laura Gómez', 'Carlos Méndez'])

    const falta = coberturaRecreadores({
      cantidad_recreadores: 2,
      recreadores_asignados: [{ id: 1, full_name: 'Andrea Ruiz' }],
    })
    assert.equal(falta.completa, false)
    assert.equal(falta.etiqueta, '1/2 · Falta 1 recreador')

    const vacio = coberturaRecreadores({ cantidad_recreadores: 2, recreadores_asignados: [] })
    assert.equal(vacio.etiqueta, '0/2 · Sin recreadores asignados')
    assert.equal(listaRecreadores({ recreador_full_name: 'Gabriel Vaquiro' })[0].nombre, 'Gabriel Vaquiro')
  })

  it('marca en curso, finalizada y sin recreadores', () => {
    const ahora = new Date(2026, 11, 25, 14, 30)
    assert.equal(estadoVisualEvento({
      fecha_evento: '2026-12-25',
      hora_inicio: '14:00',
      hora_fin: '16:00',
      estado: 'programado',
      cantidad_recreadores: 1,
      recreadores_asignados: [{ id: 1, full_name: 'Andrea Ruiz' }],
    }, ahora), 'en_curso')
    assert.equal(estadoVisualEvento({
      fecha_evento: '2026-12-25',
      hora_inicio: '08:00',
      hora_fin: '10:00',
      estado: 'finalizado',
      cantidad_recreadores: 1,
      recreadores_asignados: [{ id: 1, full_name: 'Gabriel Vaquiro' }],
    }, ahora), 'finalizada')
    assert.equal(estadoVisualEvento({
      fecha_evento: '2026-12-25',
      hora_inicio: '16:30',
      hora_fin: '18:30',
      estado: 'programado',
      cantidad_recreadores: 1,
      recreadores_asignados: [],
    }, ahora), 'sin_recreadores')
  })

  it('suma horas y encuentra el próximo día con eventos', () => {
    assert.equal(formatDuracion('08:00', '10:00'), '2 h')
    assert.equal(horasProgramadas([
      { hora_inicio: '08:00', hora_fin: '10:00' },
      { hora_inicio: '16:30', hora_fin: '18:30' },
    ]), 4)
    assert.equal(proximoDiaConEventos(new Set(['2026-12-24', '2026-12-28']), '2026-12-25'), '2026-12-28')
  })
})
