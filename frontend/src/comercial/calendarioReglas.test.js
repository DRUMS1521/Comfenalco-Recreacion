import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  BORDE_CALENDARIO_MUNICIPIO,
  BORDE_CALENDARIO_TURISMO,
  COLOR_CALENDARIO_MUNICIPIO,
  COLOR_CALENDARIO_PERMISO,
  COLOR_CALENDARIO_TURISMO,
  TEXTO_CALENDARIO_MUNICIPIO,
  TEXTO_CALENDARIO_PERMISO,
  TEXTO_CALENDARIO_TURISMO,
  estiloCalendario,
  origenCalendario,
} from './constants.js'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')

describe('reglas de color del calendario', () => {
  it('deja la actividad normal sin color especial', () => {
    const evento = { empresa: 'Banco Agrario', ciudad: 'Ibagué', tipo_servicio: 'Pausa Activa' }
    assert.equal(origenCalendario(evento), null)
    assert.equal(estiloCalendario(evento), null)
  })

  it('pinta el permiso de amarillo con texto oscuro', () => {
    const evento = { tipo_servicio: 'Permiso', empresa: 'Permiso', ciudad: 'Ibagué', observaciones: 'PERMISO PERSONAL' }
    assert.equal(origenCalendario(evento), 'permiso')
    assert.deepEqual(estiloCalendario(evento), {
      backgroundColor: COLOR_CALENDARIO_PERMISO,
      color: TEXTO_CALENDARIO_PERMISO,
      borderColor: '#CA8A04',
    })
  })

  it('pinta Turismo de rosado vivo, distinto del aguamarina', () => {
    const evento = {
      empresa: 'Comfenalco Tolima - Turismo',
      contacto: 'Turismo Comfenalco Tolima',
      ciudad: 'Ibagué',
      tipo_servicio: 'Pasadía',
    }
    assert.equal(origenCalendario(evento), 'turismo')
    assert.equal(COLOR_CALENDARIO_TURISMO, '#F472B6')
    assert.equal(BORDE_CALENDARIO_TURISMO, '#DB2777')
    assert.equal(TEXTO_CALENDARIO_TURISMO, '#2A0312')
    const estilo = estiloCalendario(evento)
    assert.deepEqual(estilo, {
      backgroundColor: COLOR_CALENDARIO_TURISMO,
      color: TEXTO_CALENDARIO_TURISMO,
      borderColor: BORDE_CALENDARIO_TURISMO,
    })
    assert.notEqual(estilo.backgroundColor, COLOR_CALENDARIO_MUNICIPIO)
    assert.notEqual(estilo.backgroundColor, COLOR_CALENDARIO_PERMISO)
  })

  it('pinta de aguamarina el viaje a un municipio distinto de Ibagué', () => {
    const evento = { empresa: 'Banco Agrario', ciudad: 'Melgar', tipo_servicio: 'Pausa Activa' }
    assert.equal(origenCalendario(evento), 'municipio')
    assert.equal(COLOR_CALENDARIO_MUNICIPIO, '#5EEAD4')
    assert.equal(BORDE_CALENDARIO_MUNICIPIO, '#14B8A6')
    assert.equal(TEXTO_CALENDARIO_MUNICIPIO, '#0F3D3E')
    assert.notEqual(COLOR_CALENDARIO_MUNICIPIO, '#1A6B3A')
    assert.deepEqual(estiloCalendario(evento), {
      backgroundColor: COLOR_CALENDARIO_MUNICIPIO,
      color: TEXTO_CALENDARIO_MUNICIPIO,
      borderColor: BORDE_CALENDARIO_MUNICIPIO,
    })
  })

  it('aplica la prioridad permiso, luego turismo, luego municipio', () => {
    assert.equal(origenCalendario({
      origen_calendario: 'permiso',
      empresa: 'Comfenalco Tolima - Turismo',
      ciudad: 'Melgar',
    }), 'permiso')
    assert.equal(origenCalendario({
      empresa: 'Comfenalco Tolima - Turismo',
      ciudad: 'Melgar',
    }), 'turismo')
  })

  it('los calendarios usan la regla y ya no pintan por tipo', () => {
    const archivos = [
      'components/CalendarAdminView.jsx',
      'components/CalendarRecreadorView.jsx',
      'components/CalendarView.jsx',
      'components/CalendarDayView.jsx',
      'comercial/CalendarioComercial.jsx',
    ]
    for (const archivo of archivos) {
      const fuente = readFileSync(join(raiz, archivo), 'utf8')
      assert.match(fuente, /estiloCalendario/)
      assert.doesNotMatch(fuente, /estiloTarjetaTipo/)
    }
  })

  it('en modo oscuro el texto de las tarjetas claras sigue oscuro', () => {
    const css = readFileSync(join(raiz, 'styles/dark.css'), 'utf8')
    assert.match(css, /\[data-origen="turismo"\] \.text-\\\[\\#0F172A\\\]/)
    assert.match(css, /\[data-origen="municipio"\] \.text-\\\[\\#0F172A\\\]/)
    assert.match(css, /\[data-origen="municipio"\] \.text-\\\[\\#166534\\\]/)
    assert.match(css, /\[data-origen="municipio"\] \.bg-\\\[\\#ECFDF5\\\]/)
  })
})
