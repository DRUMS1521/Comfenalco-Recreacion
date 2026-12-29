import { useLayoutEffect, useState } from 'react'

const MARGEN = 8
const GAP = 4

function viewportActual() {
  const visual = typeof window !== 'undefined' ? window.visualViewport : null
  return {
    width: visual?.width || window.innerWidth || 0,
    height: visual?.height || window.innerHeight || 0,
  }
}

/**
 * Calcula coordenadas `position: fixed` para un menú anclado a un campo.
 * Si no cabe debajo, lo abre hacia arriba para que no lo recorte el modal.
 */
export function calcularPosicionDropdown(rect, viewport, {
  maxHeight = 224,
  minVisible = 132,
} = {}) {
  const anchoViewport = Math.max(viewport?.width || 0, 0)
  const altoViewport = Math.max(viewport?.height || 0, 0)
  const ancho = Math.min(Math.max(rect.width || 0, 0), Math.max(anchoViewport - MARGEN * 2, 0))
  let left = rect.left || 0
  if (left + ancho > anchoViewport - MARGEN) left = anchoViewport - ancho - MARGEN
  if (left < MARGEN) left = MARGEN

  const espacioAbajo = altoViewport - (rect.bottom || 0) - GAP - MARGEN
  const espacioArriba = (rect.top || 0) - GAP - MARGEN
  const abrirArriba = espacioAbajo < Math.min(maxHeight, minVisible) && espacioArriba > espacioAbajo
  const disponible = Math.max(abrirArriba ? espacioArriba : espacioAbajo, 72)
  const alto = Math.min(maxHeight, disponible)

  if (abrirArriba) {
    return {
      placement: 'top',
      left,
      width: ancho,
      maxHeight: alto,
      top: 'auto',
      bottom: Math.max(MARGEN, altoViewport - (rect.top || 0) + GAP),
    }
  }

  return {
    placement: 'bottom',
    left,
    width: ancho,
    maxHeight: alto,
    top: (rect.bottom || 0) + GAP,
    bottom: 'auto',
  }
}

export default function useDropdownAnclado(anclaRef, abierto, opciones = {}) {
  const maxHeight = opciones.maxHeight ?? 224
  const minVisible = opciones.minVisible ?? 132
  const [coords, setCoords] = useState(null)

  useLayoutEffect(() => {
    if (!abierto) {
      setCoords(null)
      return undefined
    }

    const actualizar = () => {
      const nodo = anclaRef.current
      if (!nodo) return
      setCoords(calcularPosicionDropdown(
        nodo.getBoundingClientRect(),
        viewportActual(),
        { maxHeight, minVisible },
      ))
    }

    actualizar()
    window.addEventListener('resize', actualizar)
    window.addEventListener('scroll', actualizar, true)
    window.visualViewport?.addEventListener('resize', actualizar)
    window.visualViewport?.addEventListener('scroll', actualizar)
    return () => {
      window.removeEventListener('resize', actualizar)
      window.removeEventListener('scroll', actualizar, true)
      window.visualViewport?.removeEventListener('resize', actualizar)
      window.visualViewport?.removeEventListener('scroll', actualizar)
    }
  }, [abierto, anclaRef, maxHeight, minVisible])

  return coords
}
