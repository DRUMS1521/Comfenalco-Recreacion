import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { etiquetaPersonas, filtrarHistorial, money } from './cotizacionesHub.js'

const ITEMS = [
  { tipo: 'turismo', consecutivo: 'CTU-2026-0001', titulo: 'Plan Tolú', cliente: 'Celsia', destino_slug: 'tolu-covenas', estado_label: 'PDF listo', personas: 20, buses: 1 },
  { tipo: 'evento', consecutivo: '113102001-R-1062', titulo: 'Día de la Familia', cliente: 'Alpina', estado_label: 'En VoBo', personas: 80 },
]

describe('cotizacionesHub', () => {
  it('filtra por tipo y busca consecutivo, cliente o destino', () => {
    assert.equal(filtrarHistorial(ITEMS, { tipo: 'turismo' }).length, 1)
    assert.equal(filtrarHistorial(ITEMS, { tipo: 'eventos' })[0].cliente, 'Alpina')
    assert.equal(filtrarHistorial(ITEMS, { q: 'CTU-' })[0].consecutivo, 'CTU-2026-0001')
    assert.equal(filtrarHistorial(ITEMS, { q: 'alpina' }).length, 1)
    assert.equal(filtrarHistorial(ITEMS, { q: 'tolu' }).length, 1)
  })

  it('formatea personas con buses y montos en COP', () => {
    assert.equal(etiquetaPersonas(ITEMS[0]), '20 · 1 bus')
    assert.equal(etiquetaPersonas(ITEMS[1]), '80')
    assert.equal(money(1250000), '$ 1.250.000')
    assert.equal(money(null), '—')
  })
})
