import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HexagonPattern, { interpolarRgb, normalizarRgb } from './HexagonPattern'

function mockMatchMedia({ reduced = false, coarse = false } = {}) {
  window.matchMedia = vi.fn((query) => ({
    matches:
      (query.includes('prefers-reduced-motion') && reduced)
      || (query.includes('pointer: coarse') && coarse),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

describe('HexagonPattern', () => {
  beforeEach(() => {
    mockMatchMedia()
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1)
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    global.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('escucha pointermove en window y limpia listeners al desmontar', () => {
    const addSpy = vi.spyOn(window, 'addEventListener')
    const removeSpy = vi.spyOn(window, 'removeEventListener')

    const { unmount } = render(
      <div style={{ position: 'relative', height: 180 }}>
        <HexagonPattern interactive />
      </div>,
    )

    expect(addSpy).toHaveBeenCalledWith('pointermove', expect.any(Function), { passive: true })

    unmount()

    expect(removeSpy).toHaveBeenCalledWith('pointermove', expect.any(Function))
  })

  it('respeta prefers-reduced-motion y no adjunta tracking de mouse', () => {
    mockMatchMedia({ reduced: true })
    const addSpy = vi.spyOn(window, 'addEventListener')

    render(
      <div style={{ position: 'relative', height: 180 }}>
        <HexagonPattern interactive />
      </div>,
    )

    expect(addSpy).not.toHaveBeenCalledWith('pointermove', expect.any(Function), { passive: true })
    expect(window.requestAnimationFrame).not.toHaveBeenCalled()
  })

  it('desactiva el tracking en dispositivos táctiles', () => {
    mockMatchMedia({ coarse: true })
    const addSpy = vi.spyOn(window, 'addEventListener')

    render(
      <div style={{ position: 'relative', height: 180 }}>
        <HexagonPattern interactive />
      </div>,
    )

    expect(addSpy).not.toHaveBeenCalledWith('pointermove', expect.any(Function), { passive: true })
  })

  it('en layout fill observa el contenedor con ResizeObserver', () => {
    const observe = vi.fn()
    const disconnect = vi.fn()
    global.ResizeObserver = class {
      observe = observe
      unobserve() {}
      disconnect = disconnect
    }

    const { unmount, getByTestId } = render(
      <div data-sidebar style={{ position: 'relative', width: 272, height: 640 }}>
        <HexagonPattern
          interactive
          layout="fill"
          scale={0.84}
          intensity={0.92}
          baseOpacity={0}
          showBaseGrid={false}
          glowOpacity={0.68}
        />
      </div>,
    )

    expect(getByTestId('hexagon-pattern')).toHaveAttribute('data-hex-layout', 'fill')
    expect(observe).toHaveBeenCalled()
    unmount()
    expect(disconnect).toHaveBeenCalled()
  })

  it('mantiene la opacidad de reposo por defecto del header', () => {
    const { container } = render(
      <div style={{ position: 'relative', height: 180 }}>
        <HexagonPattern interactive />
      </div>,
    )

    const primera = container.querySelector('polygon')
    expect(Number(primera.style.opacity)).toBeCloseTo(0.42, 5)
    expect(container.querySelector('[data-testid="hexagon-pattern"]')).toHaveAttribute('data-hex-show-base-grid', 'true')
  })

  it('atenúa la malla de reposo con baseOpacity', () => {
    const { container } = render(
      <div data-sidebar style={{ position: 'relative', width: 272, height: 640 }}>
        <HexagonPattern
          interactive
          layout="fill"
          scale={0.84}
          intensity={0.78}
          baseOpacity={0.32}
          glowOpacity={0.22}
        />
      </div>,
    )

    const primera = container.querySelector('polygon')
    const reposoActual = (0.42 + 0.42 * 0.38) * 0.78
    expect(Number(primera.style.opacity)).toBeCloseTo(reposoActual * 0.32, 5)
    expect(Number(primera.style.opacity)).toBeGreaterThan(reposoActual * 0.29)
    expect(Number(primera.style.opacity)).toBeLessThan(reposoActual * 0.36)
    expect(container.querySelector('.hexagon-pattern-glow')).toHaveAttribute('data-hex-glow-opacity', '0.22')
  })

  it('oculta la reja de reposo con baseOpacity 0 y conserva el halo interactivo', () => {
    const { container, getByTestId } = render(
      <div data-sidebar style={{ position: 'relative', width: 272, height: 640 }}>
        <HexagonPattern
          interactive
          layout="fill"
          scale={0.84}
          intensity={0.92}
          baseOpacity={0}
          glowOpacity={0.68}
        />
      </div>,
    )

    const svg = getByTestId('hexagon-pattern')
    expect(svg).toHaveAttribute('data-hex-base-opacity', '0')
    expect(svg).toHaveAttribute('data-hex-show-base-grid', 'false')
    container.querySelectorAll('polygon').forEach((poligono) => {
      expect(Number(poligono.style.opacity)).toBe(0)
      expect(poligono.style.stroke).toBe('none')
    })
    expect(container.querySelector('.hexagon-pattern-glow')).toHaveAttribute('data-hex-glow-opacity', '0.68')
  })

  it('interpola el RGB del halo hacia el acento destino', () => {
    expect(normalizarRgb([245, 158, 11])).toEqual([245, 158, 11])
    expect(interpolarRgb([34, 197, 94], [245, 158, 11], 0.5)).toEqual([139.5, 177.5, 52.5])
    expect(interpolarRgb([34, 197, 94], [96, 165, 250], 1)).toEqual([96, 165, 250])
  })

  it('expone el acento por defecto en esmeralda y acepta otro RGB', () => {
    const { getByTestId, rerender } = render(
      <div style={{ position: 'relative', height: 180 }}>
        <HexagonPattern interactive />
      </div>,
    )

    expect(getByTestId('hexagon-pattern')).toHaveAttribute('data-hex-accent-rgb', '34, 197, 94')

    rerender(
      <div style={{ position: 'relative', height: 180 }}>
        <HexagonPattern interactive accentRgb={[245, 158, 11]} />
      </div>,
    )

    expect(getByTestId('hexagon-pattern')).toHaveAttribute('data-hex-accent-rgb', '245, 158, 11')
  })

  it('oculta la reja de reposo con showBaseGrid false', () => {
    const { container, getByTestId } = render(
      <div data-sidebar style={{ position: 'relative', width: 272, height: 640 }}>
        <HexagonPattern
          interactive
          layout="fill"
          scale={0.84}
          intensity={0.92}
          showBaseGrid={false}
          glowOpacity={0.68}
        />
      </div>,
    )

    expect(getByTestId('hexagon-pattern')).toHaveAttribute('data-hex-show-base-grid', 'false')
    const primera = container.querySelector('polygon')
    expect(Number(primera.style.opacity)).toBe(0)
    expect(primera.style.stroke).toBe('none')
  })
})
