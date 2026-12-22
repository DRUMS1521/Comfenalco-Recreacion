import { useCallback, useEffect, useRef, useState } from 'react'

const modalStack = []
let modalSeq = 0

function normalize(value) {
  if (value == null) return ''
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  if (typeof value === 'string') return value.trim()
  if (Array.isArray(value)) return value.map(normalize)
  if (typeof value === 'object') {
    const out = {}
    Object.keys(value).sort().forEach((key) => {
      out[key] = normalize(value[key])
    })
    return out
  }
  return value
}

export function formsEqual(a, b) {
  return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b))
}

export function isFormDirty(current, initial) {
  return !formsEqual(current, initial)
}

function isTopModal(id) {
  return modalStack[modalStack.length - 1] === id
}

/**
 * Cierre unificado de modales: backdrop, Escape, X y Cancelar pasan por
 * requestClose(). Si hay cambios sin guardar, pide confirmación.
 */
export default function useModalDismiss({
  onClose,
  isDirty = false,
  isSubmitting = false,
  enabled = true,
} = {}) {
  const idRef = useRef(null)
  if (idRef.current == null) idRef.current = ++modalSeq

  const mouseDownOnBackdrop = useRef(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const dirtyRef = useRef(isDirty)
  dirtyRef.current = isDirty
  const submittingRef = useRef(isSubmitting)
  submittingRef.current = isSubmitting

  useEffect(() => {
    if (!enabled) return undefined
    const id = idRef.current
    modalStack.push(id)
    return () => {
      const idx = modalStack.lastIndexOf(id)
      if (idx >= 0) modalStack.splice(idx, 1)
    }
  }, [enabled])

  const requestClose = useCallback(() => {
    if (submittingRef.current) return
    if (dirtyRef.current) {
      setConfirmOpen(true)
      return
    }
    onCloseRef.current?.()
  }, [])

  const keepEditing = useCallback(() => {
    setConfirmOpen(false)
  }, [])

  const discardAndClose = useCallback(() => {
    setConfirmOpen(false)
    onCloseRef.current?.()
  }, [])

  useEffect(() => {
    if (!enabled) return undefined
    const onKey = (event) => {
      if (event.key !== 'Escape') return
      if (event.defaultPrevented) return
      if (!isTopModal(idRef.current)) return
      event.preventDefault()
      event.stopPropagation()
      requestClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enabled, requestClose])

  const overlayProps = {
    onMouseDown: (event) => {
      mouseDownOnBackdrop.current = event.target === event.currentTarget
    },
    onClick: (event) => {
      if (event.target !== event.currentTarget) return
      if (!mouseDownOnBackdrop.current) return
      mouseDownOnBackdrop.current = false
      if (!isTopModal(idRef.current)) return
      requestClose()
    },
  }

  return {
    requestClose,
    overlayProps,
    confirmOpen,
    keepEditing,
    discardAndClose,
  }
}
