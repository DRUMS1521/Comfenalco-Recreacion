import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ACENTO_CALENDARIO_MUNICIPIO,
  ACENTO_CALENDARIO_PERMISO,
  ACENTO_CALENDARIO_TURISMO,
  BORDE_CALENDARIO_ORIGEN,
  ETIQUETA_CALENDARIO,
  GRADIENTE_CALENDARIO_MUNICIPIO,
  GRADIENTE_CALENDARIO_PERMISO,
  GRADIENTE_CALENDARIO_TURISMO,
  TEXTO_CALENDARIO_ORIGEN,
  estiloCalendario,
  origenCalendario,
} from './constants.js'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')

describe('reglas de color del calendario', () => {
  it('deja la actividad normal sin gradiente de origen', () => {
    const evento = { empresa: 'Banco Agrario', ciudad: 'Ibagué', tipo_servicio: 'Pausa Activa' }
    assert.equal(origenCalendario(evento), null)
    assert.equal(estiloCalendario(evento), null)
  })

  it('pinta el permiso con el gradiente ámbar y texto blanco', () => {
    const evento = { tipo_servicio: 'Permiso', empresa: 'Permiso', ciudad: 'Ibagué', observaciones: 'PERMISO PERSONAL' }
    assert.equal(origenCalendario(evento), 'permiso')
    assert.equal(GRADIENTE_CALENDARIO_PERMISO, 'linear-gradient(135deg, #F59E0B 0%, #EA580C 100%)')
    assert.equal(ACENTO_CALENDARIO_PERMISO, '#EA580C')
    assert.equal(ETIQUETA_CALENDARIO.permiso, 'PERMISO')
    assert.deepEqual(estiloCalendario(evento), {
      background: GRADIENTE_CALENDARIO_PERMISO,
      color: TEXTO_CALENDARIO_ORIGEN,
      borderColor: BORDE_CALENDARIO_ORIGEN,
      boxShadow: '0 8px 18px rgba(234, 88, 12, 0.20)',
    })
  })

  it('pinta Turismo con el gradiente rosa y texto blanco', () => {
    const evento = {
      empresa: 'Comfenalco Tolima - Turismo',
      contacto: 'Turismo Comfenalco Tolima',
      ciudad: 'Ibagué',
      tipo_servicio: 'Pasadía',
    }
    assert.equal(origenCalendario(evento), 'turismo')
    assert.equal(GRADIENTE_CALENDARIO_TURISMO, 'linear-gradient(135deg, #E11D48 0%, #BE185D 100%)')
    assert.equal(ACENTO_CALENDARIO_TURISMO, '#BE185D')
    assert.equal(ETIQUETA_CALENDARIO.turismo, 'TURISMO')
    assert.deepEqual(estiloCalendario(evento), {
      background: GRADIENTE_CALENDARIO_TURISMO,
      color: TEXTO_CALENDARIO_ORIGEN,
      borderColor: BORDE_CALENDARIO_ORIGEN,
      boxShadow: '0 8px 18px rgba(190, 24, 93, 0.20)',
    })
  })

  it('pinta el viaje a municipio con el gradiente verde azulado', () => {
    const evento = { empresa: 'Banco Agrario', ciudad: 'Melgar', tipo_servicio: 'Pausa Activa' }
    assert.equal(origenCalendario(evento), 'municipio')
    assert.equal(GRADIENTE_CALENDARIO_MUNICIPIO, 'linear-gradient(135deg, #0D9488 0%, #0F766E 100%)')
    assert.equal(ACENTO_CALENDARIO_MUNICIPIO, '#0F766E')
    assert.equal(ETIQUETA_CALENDARIO.municipio, 'MUNICIPIO')
    assert.deepEqual(estiloCalendario(evento), {
      background: GRADIENTE_CALENDARIO_MUNICIPIO,
      color: TEXTO_CALENDARIO_ORIGEN,
      borderColor: BORDE_CALENDARIO_ORIGEN,
      boxShadow: '0 8px 18px rgba(15, 118, 110, 0.20)',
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

  it('los calendarios usan la apariencia semántica y conservan el gradiente de origen', () => {
    const archivos = [
      'components/CalendarAdminView.jsx',
      'components/CalendarRecreadorView.jsx',
      'components/CalendarView.jsx',
      'components/CalendarDayView.jsx',
      'comercial/CalendarioComercial.jsx',
    ]
    for (const archivo of archivos) {
      const fuente = readFileSync(join(raiz, archivo), 'utf8')
      assert.match(fuente, /aparienciaTarjetaCalendario/)
      assert.doesNotMatch(fuente, /estiloTarjetaTipo/)
      assert.doesNotMatch(fuente, /#FACC15|#F472B6|#5EEAD4/)
      assert.doesNotMatch(fuente, /bg-white text-\[#0F172A\]/)
    }
    const comercial = readFileSync(join(raiz, 'comercial/CalendarioComercial.jsx'), 'utf8')
    const agenda = readFileSync(join(raiz, 'components/CalendarAgenda.jsx'), 'utf8')
    assert.match(comercial, /calendarioSemantico/)
    assert.match(agenda, /calendarioSemantico/)
    assert.match(comercial, /CalendarioResumen/)
    assert.match(agenda, /CalendarioResumen/)
    const dia = readFileSync(join(raiz, 'components/CalendarDayView.jsx'), 'utf8')
    assert.match(dia, /cal-badge-origen/)
    assert.match(dia, /cal-caja-clara/)
    assert.match(dia, /cal-banda-recreador/)
    assert.match(dia, /ETIQUETA_CALENDARIO/)
    assert.doesNotMatch(dia, /cal-banda-recreador-nombre[^"]*text-\[#0F172A\]/)
  })

  it('en modo oscuro la caja del recreador queda legible en todos los orígenes', () => {
    const css = readFileSync(join(raiz, 'styles/dark.css'), 'utf8')
    const claro = readFileSync(join(raiz, 'index.css'), 'utf8')
    assert.match(css, /\[data-origen="turismo"\] \.cal-caja-clara/)
    assert.match(css, /\[data-origen="permiso"\] \.cal-badge-origen/)
    assert.match(css, /html\.dark \.cal-banda-recreador\.is-origen/)
    assert.match(css, /\[data-origen="municipio"\] \.cal-banda-recreador/)
    assert.match(css, /cal-banda-recreador-nombre/)
    assert.match(css, /color: #F8FAFC !important/)
    assert.match(claro, /\.cal-banda-recreador\.is-origen/)
    assert.match(claro, /color: #0F172A/)
  })
})
