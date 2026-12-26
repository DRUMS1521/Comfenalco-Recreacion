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
})
