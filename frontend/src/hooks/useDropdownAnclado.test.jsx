import { describe, expect, it } from 'vitest'
import { calcularPosicionDropdown } from './useDropdownAnclado'

describe('calcularPosicionDropdown', () => {
  it('abre debajo del campo cuando hay espacio en el viewport', () => {
    const pos = calcularPosicionDropdown(
      { top: 180, bottom: 224, left: 40, width: 360 },
      { width: 1440, height: 900 },
    )
    expect(pos.placement).toBe('bottom')
    expect(pos.top).toBe(228)
    expect(pos.left).toBe(40)
    expect(pos.width).toBe(360)
    expect(pos.maxHeight).toBe(224)
  })

  it('abre hacia arriba si el campo está cerca del borde inferior', () => {
    const pos = calcularPosicionDropdown(
      { top: 760, bottom: 804, left: 24, width: 340 },
      { width: 390, height: 844 },
      { maxHeight: 224, minVisible: 132 },
    )
    expect(pos.placement).toBe('top')
    expect(pos.bottom).toBe(844 - 760 + 4)
    expect(pos.maxHeight).toBeGreaterThan(120)
  })

  it('mantiene el menú dentro del viewport en pantallas estrechas', () => {
    const pos = calcularPosicionDropdown(
      { top: 200, bottom: 244, left: 360, width: 80 },
      { width: 390, height: 844 },
    )
    expect(pos.left).toBeGreaterThanOrEqual(8)
    expect(pos.left + pos.width).toBeLessThanOrEqual(390 - 8)
  })
})
