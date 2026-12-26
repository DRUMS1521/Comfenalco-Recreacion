import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  COLOR_TIPO,
  TIPOS_SERVICIO,
  TIPOS_SERVICIO_NUEVOS,
  colorTipo,
  opcionesTipoServicio,
} from './constants.js'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')

describe('catálogo de tipos de actividad', () => {
  it('agrega los cinco tipos nuevos antes de Otro', () => {
    assert.equal(TIPOS_SERVICIO.at(-1), 'Otro')
    assert.deepEqual(TIPOS_SERVICIO.slice(-6, -1), TIPOS_SERVICIO_NUEVOS)
    for (const tipo of TIPOS_SERVICIO_NUEVOS) {
      assert.ok(TIPOS_SERVICIO.includes(tipo))
      assert.ok(TIPOS_SERVICIO.indexOf(tipo) < TIPOS_SERVICIO.indexOf('Otro'))
    }
  })

  it('asigna un color propio a cada tipo del catálogo', () => {
    for (const tipo of TIPOS_SERVICIO) {
      assert.ok(COLOR_TIPO[tipo], `falta color para ${tipo}`)
      assert.equal(colorTipo(tipo), COLOR_TIPO[tipo])
    }
    const coloresNuevos = TIPOS_SERVICIO_NUEVOS.map((tipo) => COLOR_TIPO[tipo])
    assert.equal(new Set(coloresNuevos).size, TIPOS_SERVICIO_NUEVOS.length)
  })

  it('conserva un tipo histórico al editar y deja Otro al final', () => {
    const opciones = opcionesTipoServicio('Rumba')
    assert.equal(opciones.at(-1), 'Otro')
    assert.ok(opciones.includes('Rumba'))
    assert.ok(opciones.indexOf('Baby Shower') < opciones.indexOf('Otro'))
  })

  it('los formularios usan el catálogo compartido', () => {
    const solicitud = readFileSync(join(raiz, 'components/SolicitudModal.jsx'), 'utf8')
    const repro = readFileSync(join(raiz, 'comercial/ReprogramarModal.jsx'), 'utf8')
    assert.match(solicitud, /opcionesTipoServicio/)
    assert.match(repro, /opcionesTipoServicio/)
    assert.doesNotMatch(solicitud, /'Rumba Dorada',\s*'Otro'/)
  })
})
