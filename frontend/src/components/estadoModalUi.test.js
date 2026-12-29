import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  ESTADOS_DESTINO,
  destinoNuevoLabel,
  destinoPorDefecto,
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

  it('ofrece solo Programado y Por Corregir como destinos', () => {
    assert.deepEqual(ESTADOS_DESTINO, ['programado', 'por corregir'])
    assert.equal(destinoSeleccionable('pendiente', 'pendiente'), false)
    assert.equal(destinoSeleccionable('pendiente', 'programado'), false)
    assert.equal(destinoSeleccionable('programado', 'pendiente'), true)
    assert.equal(destinoSeleccionable('programado', 'programado'), true)
    assert.equal(destinoSeleccionable('por corregir', 'pendiente'), true)
    assert.equal(destinoSeleccionable('por corregir', 'por corregir'), false)
    assert.equal(destinoSeleccionable('por corregir', 'devuelto'), false)
    assert.equal(subtituloDestino('programado', 'pendiente'), 'Agendar')
    assert.equal(subtituloDestino('por corregir', 'pendiente'), 'Devolver')
    assert.equal(subtituloDestino('programado', 'programado'), 'Actualizar')
    assert.equal(subtituloDestino('por corregir', 'por corregir'), 'Actual')
  })

  it('preselecciona un destino coherente según el estado actual', () => {
    assert.equal(destinoPorDefecto('pendiente'), 'programado')
    assert.equal(destinoPorDefecto('por corregir'), 'programado')
    assert.equal(destinoPorDefecto('devuelto'), 'programado')
    assert.equal(destinoPorDefecto('devuelta por recreacion'), 'programado')
    assert.equal(destinoPorDefecto('programado'), null)
  })

  it('no habilita un destino igual al actual, salvo actualizar Programado', () => {
    assert.equal(hayDestinoNuevo(null, 'pendiente'), false)
    assert.equal(hayDestinoNuevo('pendiente', 'pendiente'), false)
    assert.equal(hayDestinoNuevo('pendiente', 'programado'), false)
    assert.equal(hayDestinoNuevo('programado', 'pendiente'), true)
    assert.equal(hayDestinoNuevo('programado', 'programado'), true)
    assert.equal(hayDestinoNuevo('por corregir', 'por corregir'), false)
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
    assert.equal(etiquetaContinuarDestino(null, 'pendiente'), 'Continuar')
    assert.equal(etiquetaContinuarDestino('programado', 'pendiente'), 'Continuar a Programado')
    assert.equal(etiquetaContinuarDestino('por corregir', 'pendiente'), 'Continuar a Por Corregir')
    assert.equal(etiquetaContinuarDestino('programado', 'programado'), 'Continuar a Programado')
  })

  it('nombra la anulación de una solicitud como cancelación, no como eliminación', () => {
    assert.equal(etiquetaEstado('eliminado'), 'Cancelar solicitud')
    assert.notEqual(etiquetaEstado('eliminado'), 'Eliminar')
    assert.notEqual(etiquetaEstado('eliminado'), 'Eliminar solicitud')
  })
})
