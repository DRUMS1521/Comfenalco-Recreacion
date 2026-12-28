import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '../..')

describe('cuadrícula del calendario', () => {
  it('la vista Mes delimita todos los días con líneas visibles', () => {
    const vista = readFileSync(join(raiz, 'components/CalendarView.jsx'), 'utf8')
    const comercial = readFileSync(join(raiz, 'comercial/CalendarioComercial.jsx'), 'utf8')
    const css = readFileSync(join(raiz, 'styles/dark.css'), 'utf8')

    assert.match(vista, /data-testid="calendario-mes"/)
    assert.match(vista, /cal-mes-grid/)
    assert.match(vista, /cal-mes-celda/)
    assert.match(vista, /is-fuera/)
    assert.match(vista, /data-testid="calendario-mes-dia"/)
    assert.doesNotMatch(vista, /calendario-mes-dia[\s\S]*border-transparent/)
    assert.match(comercial, /cal-mes/)
    assert.match(comercial, /cal-mes-grid/)
    assert.match(css, /\.cal-mes\s*\{[^}]*--cal-mes-linea:\s*#CBD5E1/s)
    assert.match(css, /\.cal-mes-head\s*\{[^}]*background:\s*var\(--cal-mes-head\)/s)
    assert.match(css, /--cal-mes-head:\s*#0F172A/)
    assert.match(css, /--cal-mes-hoy-borde:\s*#1A6B3A/)
    assert.match(css, /\.cal-tarjeta--programada/)
    assert.match(css, /\.cal-tarjeta--sin_recreador/)
    assert.match(css, /\.cal-tarjeta--interna/)
    assert.match(css, /\.cal-mes-celda\.is-hoy\s*\{[^}]*var\(--cal-mes-hoy-borde\)/s)
    assert.match(css, /html\.dark \.cal-mes/)
  })

  it('Semana y Día conservan divisores con el mismo contraste', () => {
    const comercial = readFileSync(join(raiz, 'comercial/CalendarioComercial.jsx'), 'utf8')
    const dia = readFileSync(join(raiz, 'components/CalendarDayView.jsx'), 'utf8')
    const recreador = readFileSync(join(raiz, 'components/CalendarRecreadorView.jsx'), 'utf8')
    const css = readFileSync(join(raiz, 'styles/dark.css'), 'utf8')

    assert.match(comercial, /cal-semana/)
    assert.match(dia, /cal-dia-semana/)
    assert.match(dia, /cal-dia-franja/)
    assert.match(recreador, /border-\[#CBD5E1\]/)
    assert.match(css, /\.cal-semana\s*\{/)
    assert.match(css, /\.cal-dia-semana\s*\{/)
    assert.match(css, /--cronograma-grid:\s*#CBD5E1/)
  })
})
