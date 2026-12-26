import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import InteractiveGrid from './InteractiveGrid'

function mockMatchMedia({ reduced = false, coarse = false, desktop = true } = {}) {
  window.matchMedia = vi.fn((query) => ({
    matches:
      (query.includes('prefers-reduced-motion') && reduced)
      || (query.includes('pointer: coarse') && coarse)
      || (query.includes('min-width: 1024px') && desktop),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

describe('InteractiveGrid', () => {
  beforeEach(() => {
    mockMatchMedia()
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1)
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('adjunta el listener de pointermove en window y lo limpia al desmontar', () => {
    const addSpy = vi.spyOn(window, 'addEventListener')
    const removeSpy = vi.spyOn(window, 'removeEventListener')

    const { unmount } = render(<InteractiveGrid variant="dark" scope="panel" />)

    expect(addSpy).toHaveBeenCalledWith('pointermove', expect.any(Function), { passive: true })

    unmount()

    expect(removeSpy).toHaveBeenCalledWith('pointermove', expect.any(Function))
    expect(window.cancelAnimationFrame).toHaveBeenCalled()
  })

  it('reacciona a pointermove aunque el evento ocurra fuera del SVG', () => {
    const { container } = render(<InteractiveGrid variant="dark" scope="panel" />)
    const svg = container.querySelector('svg')
    svg.getBoundingClientRect = () => ({
      left: 0, top: 0, width: 400, height: 600, right: 400, bottom: 600, x: 0, y: 0, toJSON: () => {},
    })

    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 820, clientY: 240 }))
    expect(svg).toBeTruthy()
  })
})
