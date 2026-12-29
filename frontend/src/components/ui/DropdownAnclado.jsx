import { forwardRef } from 'react'
import { createPortal } from 'react-dom'
import useDropdownAnclado from '../../hooks/useDropdownAnclado'

/**
 * Lista desplegable en portal sobre `document.body`.
 * Evita que `overflow` del modal recorte el menú `absolute`.
 */
const DropdownAnclado = forwardRef(function DropdownAnclado({
  anclaRef,
  abierto,
  maxHeight = 224,
  className = '',
  style,
  children,
  ...props
}, ref) {
  const coords = useDropdownAnclado(anclaRef, abierto, { maxHeight })
  if (!abierto || typeof document === 'undefined') return null

  const posicion = coords || {
    top: 0,
    left: 0,
    width: 0,
    maxHeight,
    bottom: 'auto',
  }

  return createPortal(
    <ul
      ref={ref}
      data-dropdown-portal=""
      className={`fixed z-[65] overflow-y-auto overscroll-contain ${className}`}
      style={{
        position: 'fixed',
        top: posicion.top,
        bottom: posicion.bottom,
        left: posicion.left,
        width: posicion.width,
        maxHeight: posicion.maxHeight,
        ...style,
      }}
      {...props}
    >
      {children}
    </ul>,
    document.body,
  )
})

export default DropdownAnclado
