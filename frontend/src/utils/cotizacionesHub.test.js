import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  etiquetaId,
  etiquetaParticipantes,
  etiquetaPersonas,
  filtrarHistorial,
  lineasResumen,
  money,
  totalHistorial,
  valorCotizado,
} from './cotizacionesHub.js'

const ITEMS = [
  { id: 12, tipo: 'turismo', consecutivo: 'CTU-2026-0001', titulo: 'Plan Tolú', cliente: 'Celsia', destino_slug: 'tolu-covenas', estado_label: 'PDF listo', personas: 20, buses: 1 },
  { id: 9, tipo: 'evento', consecutivo: '113102001-R-1062', titulo: 'Día de la Familia', cliente: 'Alpina', estado_label: 'En VoBo', personas: 80 },
]

describe('cotizacionesHub', () => {
  it('filtra por tipo y busca consecutivo, cliente o destino', () => {
    assert.equal(filtrarHistorial(ITEMS, { tipo: 'turismo' }).length, 1)
    assert.equal(filtrarHistorial(ITEMS, { tipo: 'eventos' })[0].cliente, 'Alpina')
    assert.equal(filtrarHistorial(ITEMS, { q: 'CTU-' })[0].consecutivo, 'CTU-2026-0001')
    assert.equal(filtrarHistorial(ITEMS, { q: 'alpina' }).length, 1)
    assert.equal(filtrarHistorial(ITEMS, { q: 'tolu' }).length, 1)
    assert.equal(filtrarHistorial(ITEMS, { q: '12' })[0].id, 12)
    assert.equal(filtrarHistorial(ITEMS, { q: '#12' })[0].id, 12)
    assert.equal(filtrarHistorial(ITEMS, { q: '#9' })[0].cliente, 'Alpina')
    assert.equal(etiquetaId(ITEMS[0]), 'ID #12')
  })

  it('formatea personas con buses y montos en COP', () => {
    assert.equal(etiquetaPersonas(ITEMS[0]), '20 · 1 bus')
    assert.equal(etiquetaPersonas(ITEMS[1]), '80')
    assert.equal(money(1250000), '$ 1.250.000')
    assert.equal(money(null), '—')
  })

  it('muestra raya o Por definir cuando el evento no tiene valor', () => {
    const eventoSinValor = { tipo: 'evento', total: 0, personas: 80 }
    const eventoNulo = { tipo: 'evento', total: null, personas: 40 }
    const turismo = { tipo: 'turismo', total: 10800000, personas: 20, buses: 1 }
    assert.equal(totalHistorial(eventoSinValor), '—')
    assert.equal(totalHistorial(eventoNulo), '—')
    assert.equal(valorCotizado(eventoSinValor), 'Por definir')
    assert.equal(totalHistorial(turismo), '$ 10.800.000')
    assert.equal(etiquetaParticipantes(ITEMS[1]), '80 personas')
    assert.equal(etiquetaParticipantes(ITEMS[0]), '20 personas · 1 bus')
    assert.deepEqual(
      lineasResumen({ tipo: 'evento', cliente: 'Alpina', ciudad: 'Ibagué', promotor_nombre: 'Laura Gómez' }),
      ['Empresa: Alpina', 'Ciudad: Ibagué', 'Promotor: Laura Gómez'],
    )
  })
})
