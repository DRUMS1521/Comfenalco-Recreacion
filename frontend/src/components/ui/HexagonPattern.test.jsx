import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HexagonPattern from './HexagonPattern'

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
        <HexagonPattern interactive layout="fill" scale={0.84} intensity={0.78} />
      </div>,
    )

    expect(getByTestId('hexagon-pattern')).toHaveAttribute('data-hex-layout', 'fill')
    expect(observe).toHaveBeenCalled()
    unmount()
    expect(disconnect).toHaveBeenCalled()
  })
})
