import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  destinoNuevoLabel,
  destinoSeleccionable,
  etiquetaContinuarDestino,
  etiquetaEstado,
  hayDestinoNuevo,
  notaContextual,
  subtituloDestino,
  subtituloModal,
} from './estadoModalUi.js'

describe('estadoModalUi', () => {
  it('arma el subtítulo con empresa sin NIT y el id de la solicitud', () => {
    assert.equal(
      subtituloModal({ id: 32, empresa: 'Postobón - NIT 890.123.456-7' }),
      'Postobón · Solicitud #32',
    )
    assert.equal(
      subtituloModal({
        id: 32,
        empresa: 'Postobón - NIT 890.123.456-7',
        tipo_servicio: 'Recreación dirigida',
      }),
      'Postobón · Recreación dirigida',
    )
  })

  it('marca el estado actual y deja Programado reelegible para actualizar', () => {
    assert.equal(destinoSeleccionable('pendiente', 'pendiente'), false)
    assert.equal(destinoSeleccionable('programado', 'pendiente'), true)
    assert.equal(destinoSeleccionable('programado', 'programado'), true)
    assert.equal(subtituloDestino('pendiente', 'pendiente'), 'Actual')
    assert.equal(subtituloDestino('programado', 'pendiente'), 'Agendar')
    assert.equal(subtituloDestino('por corregir', 'pendiente'), 'Devolver')
    assert.equal(subtituloDestino('pendiente', 'programado'), 'En espera')
  })

  it('no habilita un destino igual al actual, salvo actualizar Programado', () => {
    assert.equal(hayDestinoNuevo(null, 'pendiente'), false)
    assert.equal(hayDestinoNuevo('pendiente', 'pendiente'), false)
    assert.equal(hayDestinoNuevo('programado', 'pendiente'), true)
    assert.equal(hayDestinoNuevo('programado', 'programado'), true)
    assert.equal(destinoNuevoLabel(null, 'pendiente'), 'Elige un destino')
    assert.equal(destinoNuevoLabel('programado', 'pendiente'), 'Programado')
  })

  it('explica el siguiente paso según el destino elegido', () => {
    assert.equal(notaContextual(null, 'pendiente'), 'Elige un destino distinto al estado actual.')
    assert.equal(
      notaContextual('programado', 'pendiente'),
      'Al continuar podrás confirmar o ajustar horario y recreadores.',
    )
    assert.equal(
      notaContextual('por corregir', 'pendiente'),
      'Al continuar podrás indicar el motivo para devolver la solicitud.',
    )
    assert.equal(
      notaContextual('pendiente', 'programado'),
      'La solicitud volverá a espera de revisión de coordinación.',
    )
    assert.equal(etiquetaContinuarDestino(null, 'pendiente'), 'Continuar')
    assert.equal(etiquetaContinuarDestino('programado', 'pendiente'), 'Continuar a Programado')
    assert.equal(etiquetaContinuarDestino('por corregir', 'pendiente'), 'Continuar a Por Corregir')
    assert.equal(etiquetaContinuarDestino('pendiente', 'programado'), 'Continuar a Pendiente')
  })

  it('nombra la anulación de una solicitud como cancelación, no como eliminación', () => {
    assert.equal(etiquetaEstado('eliminado'), 'Cancelar solicitud')
    assert.notEqual(etiquetaEstado('eliminado'), 'Eliminar')
    assert.notEqual(etiquetaEstado('eliminado'), 'Eliminar solicitud')
  })
})
