import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  esSolicitudDeportes,
  esSolicitudEntreAreas,
  nombreVisibleEntreAreas,
  notificacionMencionaDeportes,
} from './entreAreas.js'

describe('solicitudes de Deportes y entre áreas', () => {
  it('detecta la etiqueta Deportes y la modalidad interna', () => {
    assert.equal(esSolicitudDeportes({ area_solicitante: 'Deportes' }), true)
    assert.equal(esSolicitudEntreAreas({ es_entre_areas: true }), true)
    assert.equal(esSolicitudDeportes({ area_solicitante: 'Turismo' }), false)
  })

  it('arma el nombre visible con el lugar', () => {
    assert.equal(
      nombreVisibleEntreAreas({
        es_entre_areas: true,
        area_solicitante: 'Deportes',
        direccion: 'Coliseo',
        empresa: 'Comfenalco · Entre áreas (Deportes)',
      }),
      'Comfenalco · Entre áreas (Deportes) · Coliseo',
    )
  })

  it('reconoce Deportes en el texto de una notificación', () => {
    assert.equal(
      notificacionMencionaDeportes({ titulo: 'Solicitud #12 de Deportes lista para programar' }),
      true,
    )
  })
})
