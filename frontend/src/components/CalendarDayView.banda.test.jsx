import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')

describe('banda de recreador en tarjetas del calendario', () => {
  it('usa clases propias para label y nombre, sin text-[#0F172A]', () => {
    const fuente = readFileSync(join(raiz, 'components/CalendarDayView.jsx'), 'utf8')
    expect(fuente).toMatch(/cal-banda-recreador/)
    expect(fuente).toMatch(/cal-banda-recreador-nombre/)
    expect(fuente).not.toMatch(/cal-banda-recreador-nombre[^"`]*text-\[#0F172A\]/)
  })

  it('en modo oscuro el CSS fuerza texto claro sobre fondo slate', () => {
    const css = readFileSync(join(raiz, 'styles/dark.css'), 'utf8')
    expect(css).toMatch(/html\.dark \.cal-banda-recreador\.is-origen/)
    expect(css).toMatch(/rgba\(15, 23, 42, 0\.62\)/)
    expect(css).toMatch(/\.cal-banda-recreador-nombre/)
  })
})
