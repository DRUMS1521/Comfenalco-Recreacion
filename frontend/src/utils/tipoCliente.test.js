import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  esSecretariaRecreacion,
  esSolicitantePersona,
  etiquetaTipoCliente,
  nombreVisibleSolicitud,
  puedeElegirTipoCliente,
} from './tipoCliente.js'

describe('esSecretariaRecreacion', () => {
  it('acepta Secretaria y Secretario, con o sin tilde', () => {
    assert.equal(esSecretariaRecreacion({ cargo: 'Secretaria de Recreación', is_admin: true }), true)
    assert.equal(esSecretariaRecreacion({ cargo: 'Secretaría de Recreación', is_admin: true }), true)
    assert.equal(esSecretariaRecreacion({ cargo: 'Secretario de Recreación', is_admin: true }), true)
    assert.equal(esSecretariaRecreacion({ cargo: 'Secretário de Recreación', is_admin: true }), true)
  })

  it('rechaza Jefe, Super Admin y otros roles aunque sean admin', () => {
    assert.equal(esSecretariaRecreacion({ cargo: 'Jefe de Recreación', is_admin: true, is_super_admin: true }), false)
    assert.equal(esSecretariaRecreacion({ cargo: 'Promotor Comercial', is_promotor: true }), false)
    assert.equal(esSecretariaRecreacion({ is_admin: true }), false)
  })
})

describe('puedeElegirTipoCliente', () => {
  it('habilita a Secretaria, Secretario, Jefe de Recreación y Super Admin', () => {
    assert.equal(puedeElegirTipoCliente({ cargo: 'Secretaria de Recreación', is_admin: true }), true)
    assert.equal(puedeElegirTipoCliente({ cargo: 'Secretario de Recreación', is_admin: true }), true)
    assert.equal(puedeElegirTipoCliente({ cargo: 'Jefe de Recreación', is_admin: true }), true)
    assert.equal(puedeElegirTipoCliente({ cargo: 'Jefe de Recreación', is_admin: true, is_super_admin: true }), true)
    assert.equal(puedeElegirTipoCliente({ is_super_admin: true }), true)
  })

  it('bloquea a Promotor, Gestor, Jefe de Mercadeo y Solicitante de área', () => {
    assert.equal(puedeElegirTipoCliente({ cargo: 'Promotor Comercial', is_promotor: true }), false)
    assert.equal(puedeElegirTipoCliente({ cargo: 'Gestor Comercial', is_gestor: true }), false)
    assert.equal(puedeElegirTipoCliente({ cargo: 'Jefe de Mercadeo', is_jefe_mercadeo: true }), false)
    assert.equal(puedeElegirTipoCliente({ cargo: 'Turismo', is_solicitante_area: true }), false)
    assert.equal(puedeElegirTipoCliente(null), false)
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

  it('muestra un nombre claro para solicitudes entre áreas', () => {
    assert.equal(
      nombreVisibleSolicitud({
        es_entre_areas: true,
        area_solicitante: 'Deportes',
        empresa: 'Comfenalco · Entre áreas (Deportes) · Parque Deportivo',
        direccion: 'Parque Deportivo',
      }),
      'Comfenalco · Entre áreas (Deportes) · Parque Deportivo',
    )
  })
})
