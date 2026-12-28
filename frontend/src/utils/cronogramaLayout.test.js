import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CRONOGRAMA_COL_DIA_ESCRITORIO,
  CRONOGRAMA_COL_DIA_MOVIL,
  CRONOGRAMA_COL_RECREADOR_ESCRITORIO,
  CRONOGRAMA_COL_RECREADOR_MOVIL,
  CRONOGRAMA_DIAS,
  anchosColumnasDias,
  columnasDiasUniformes,
} from './cronogramaLayout.js'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')

describe('anchos del Cronograma Semanal', () => {
  it('define 7 columnas de día con el mismo ancho en móvil y escritorio', () => {
    const movil = anchosColumnasDias(false)
    const escritorio = anchosColumnasDias(true)
    assert.equal(movil.length, CRONOGRAMA_DIAS)
    assert.equal(escritorio.length, CRONOGRAMA_DIAS)
    assert.equal(columnasDiasUniformes(movil), true)
    assert.equal(columnasDiasUniformes(escritorio), true)
    assert.ok(movil.every((ancho) => ancho === CRONOGRAMA_COL_DIA_MOVIL))
    assert.ok(escritorio.every((ancho) => ancho === CRONOGRAMA_COL_DIA_ESCRITORIO))
  })

  it('rechaza anchos desiguales como el miércoles estirado', () => {
    assert.equal(columnasDiasUniformes([180, 180, 246, 180, 180, 180, 180]), false)
    assert.equal(columnasDiasUniformes([180, 180, 180.4, 180, 180, 180, 180]), true)
  })

  it('fija table-layout y colgroup en la hoja de estilos y en la vista admin', () => {
    const css = readFileSync(join(raiz, 'styles/dark.css'), 'utf8')
    const vista = readFileSync(join(raiz, 'components/CalendarAdminView.jsx'), 'utf8')

    assert.match(css, /\.cronograma-semanal-table\s*\{[^}]*table-layout:\s*fixed/s)
    assert.match(css, new RegExp(`--cronograma-col-recreador:\\s*${CRONOGRAMA_COL_RECREADOR_MOVIL}px`))
    assert.match(css, new RegExp(`--cronograma-col-dia:\\s*${CRONOGRAMA_COL_DIA_MOVIL}px`))
    assert.match(css, new RegExp(`--cronograma-col-recreador:\\s*${CRONOGRAMA_COL_RECREADOR_ESCRITORIO}px`))
    assert.match(css, new RegExp(`--cronograma-col-dia:\\s*${CRONOGRAMA_COL_DIA_ESCRITORIO}px`))

    assert.match(vista, /<colgroup>/)
    assert.match(vista, /cronograma-col-recreador/)
    assert.match(vista, /cronograma-col-dia/)
    assert.match(vista, /nombreVisibleSolicitud/)
  })
})
