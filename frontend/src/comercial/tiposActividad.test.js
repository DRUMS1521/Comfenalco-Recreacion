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
  estiloTarjetaTipo,
  opcionesTipoServicio,
  textoSobreTipo,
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

  it('pinta la tarjeta con el color del tipo y texto contrastado', () => {
    const estilo = estiloTarjetaTipo('Fiesta Infantil')
    assert.equal(estilo.backgroundColor, COLOR_TIPO['Fiesta Infantil'])
    assert.equal(estilo.color, textoSobreTipo('Fiesta Infantil'))
    assert.equal(textoSobreTipo('Recreación Corporativa'), '#0F172A')
    assert.equal(textoSobreTipo('Pausa Activa'), '#FFFFFF')
    assert.equal(textoSobreTipo('Rumba Kids'), '#0F172A')
    assert.equal(textoSobreTipo('Decoración'), '#0F172A')
    assert.equal(textoSobreTipo('Cardio Rumba'), '#0F172A')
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
    const admin = readFileSync(join(raiz, 'components/CalendarAdminView.jsx'), 'utf8')
    const recreador = readFileSync(join(raiz, 'components/CalendarRecreadorView.jsx'), 'utf8')
    const mes = readFileSync(join(raiz, 'components/CalendarView.jsx'), 'utf8')
    assert.match(solicitud, /opcionesTipoServicio/)
    assert.match(repro, /opcionesTipoServicio/)
    assert.match(admin, /estiloTarjetaTipo/)
    assert.match(recreador, /estiloTarjetaTipo/)
    assert.match(mes, /estiloTarjetaTipo/)
    assert.doesNotMatch(solicitud, /'Rumba Dorada',\s*'Otro'/)
  })
})
