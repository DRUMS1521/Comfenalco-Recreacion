const PREFIJO = 'comfenalco.dashboard.vista'

export function rolVista(user) {
  if (user?.is_super_admin) return 'super_admin'
  if (user?.is_admin) return 'admin'
  return 'otro'
}

export function claveVistaDashboard(user) {
  const id = user?.id || user?.user_id || user?.username || 'anon'
  return `${PREFIJO}.${id}.${rolVista(user)}`
}

export function leerVistaDashboard(user, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    const valor = storage?.getItem(claveVistaDashboard(user))
    if (valor === 'clasica' || valor === '3d') return valor
  } catch {
    /* almacenamiento no disponible */
  }
  return '3d'
}

export function guardarVistaDashboard(user, vista, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  const siguiente = vista === 'clasica' ? 'clasica' : '3d'
  try {
    storage?.setItem(claveVistaDashboard(user), siguiente)
  } catch {
    /* almacenamiento no disponible */
  }
  return siguiente
}

export function puedeVerDashboard3d(user) {
  return Boolean(user?.is_admin || user?.is_super_admin)
}
