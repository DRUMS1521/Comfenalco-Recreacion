import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  esSecretariaRecreacion,
  esSolicitantePersona,
  etiquetaTipoCliente,
  nombreVisibleSolicitud,
} from './tipoCliente.js'

describe('esSecretariaRecreacion', () => {
  it('acepta el cargo exacto Secretaria de Recreación', () => {
    assert.equal(esSecretariaRecreacion({ cargo: 'Secretaria de Recreación', is_admin: true }), true)
  })

  it('rechaza Jefe, Super Admin y otros roles aunque sean admin', () => {
    assert.equal(esSecretariaRecreacion({ cargo: 'Jefe de Recreación', is_admin: true, is_super_admin: true }), false)
    assert.equal(esSecretariaRecreacion({ cargo: 'Promotor Comercial', is_promotor: true }), false)
    assert.equal(esSecretariaRecreacion({ is_admin: true }), false)
  })
})

describe('nombreVisibleSolicitud', () => {
  it('muestra el nombre completo de afiliado y particular', () => {
    assert.equal(
      nombreVisibleSolicitud({ tipo_cliente: 'afiliado', nombre_cliente: 'Ana Pérez', empresa: 'Ana Pérez' }),
      'Ana Pérez',
    )
    assert.equal(etiquetaTipoCliente('particular'), 'Particular')
    assert.equal(esSolicitantePersona({ tipo_cliente: 'empresarial' }), false)
  })

  it('conserva el nombre de empresa sin NIT', () => {
    assert.equal(
      nombreVisibleSolicitud({ tipo_cliente: 'empresarial', empresa: 'Alpina S.A. - Nit 860.025.900-2' }),
      'Alpina S.A.',
    )
  })
})
