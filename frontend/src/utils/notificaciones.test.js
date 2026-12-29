import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  acentoDeTipo,
  destinoDeNotificacion,
  recortarResumen,
  solicitudIdDesdeNotificacion,
  tiempoRelativo,
} from './notificaciones.js'

describe('notificaciones UI helpers', () => {
  it('asigna acento por tipo', () => {
    assert.equal(acentoDeTipo('asignacion'), 'verde')
    assert.equal(acentoDeTipo('cambio_horario'), 'ambar')
    assert.equal(acentoDeTipo('devuelta'), 'coral')
    assert.equal(acentoDeTipo('finalizada'), 'azul')
  })

  it('formatea tiempo relativo en español', () => {
    const ahora = Date.parse('2026-12-25T15:00:00-05:00')
    assert.equal(tiempoRelativo('2026-12-25T14:58:00-05:00', ahora), 'Hace 2 min')
    assert.equal(tiempoRelativo('2026-12-24T15:00:00-05:00', ahora), 'Ayer')
  })

  it('recorta el resumen del toast', () => {
    assert.equal(recortarResumen('corto'), 'corto')
    assert.ok(recortarResumen('x'.repeat(200), 20).endsWith('…'))
  })

  it('completa solicitud= en el destino del clic', () => {
    assert.equal(solicitudIdDesdeNotificacion({ solicitud_id: 42 }), '42')
    assert.equal(
      destinoDeNotificacion({
        solicitud_id: 42,
        url_destino: '/dashboard?vista=lista',
      }),
      '/dashboard?vista=lista&solicitud=42',
    )
    assert.equal(
      destinoDeNotificacion({
        solicitud_id: 7,
        url_destino: '/dashboard?vista=inicio&solicitud=7',
      }),
      '/dashboard?vista=inicio&solicitud=7',
    )
  })

  it('reubica destinos antiguos al rol actual y conserva solicitud=', () => {
    const admin = { is_admin: true }
    const promotor = { is_promotor: true, cargo: 'Promotor Comercial' }
    const gestor = { is_gestor: true, cargo: 'Gestor Comercial' }
    const jefe = { is_jefe_mercadeo: true, cargo: 'Jefe de Mercadeo' }
    const recreador = { is_recreador: true }
    const cotizador = { is_cotizador: true }
    const deportes = { cargo: 'Coordinador de Deportes', is_solicitante_area: true }

    assert.equal(
      destinoDeNotificacion({ solicitud_id: 42, url_destino: '/dashboard?vista=inicio' }, admin),
      '/dashboard?vista=lista&solicitud=42',
    )
    assert.equal(
      destinoDeNotificacion({ solicitud_id: 8, url_destino: '/dashboard?vista=lista' }, promotor),
      '/dashboard?vista=inicio&solicitud=8',
    )
    assert.equal(
      destinoDeNotificacion({ solicitud_id: 9, url_destino: '/dashboard' }, gestor),
      '/dashboard?vista=validacion&solicitud=9',
    )
    assert.equal(
      destinoDeNotificacion({ solicitud_id: 10, url_destino: '/dashboard?vista=lista&solicitud=10' }, jefe),
      '/dashboard?solicitud=10',
    )
    assert.equal(
      destinoDeNotificacion({ solicitud_id: 11, url_destino: '/dashboard?vista=inicio' }, recreador),
      '/dashboard?vista=lista&solicitud=11',
    )
    assert.equal(
      destinoDeNotificacion({ solicitud_id: 12, url_destino: '/dashboard?vista=lista' }, deportes),
      '/dashboard?vista=lista&solicitud=12',
    )
    assert.equal(
      destinoDeNotificacion({ url_destino: '/dashboard?vista=cotizaciones' }, cotizador),
      '/dashboard?vista=cotizaciones',
    )
    assert.equal(
      destinoDeNotificacion({ url_destino: '/dashboard?vista=horas-extra' }, recreador),
      '/dashboard?vista=horas-extra',
    )
  })
})
