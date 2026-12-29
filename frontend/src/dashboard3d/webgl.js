export function detectarWebGL(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return false
  try {
    const canvas = doc.createElement('canvas')
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl')
    return Boolean(gl)
  } catch {
    return false
  }
}

export function acotarPixelRatio(dpr = typeof window !== 'undefined' ? window.devicePixelRatio : 1) {
  const valor = Number(dpr) || 1
  return Math.min(Math.max(valor, 1), 2)
}
