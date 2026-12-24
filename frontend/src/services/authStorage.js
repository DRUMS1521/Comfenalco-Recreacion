/**
 * Persistencia de sesión: un único almacenamiento (localStorage).
 * sessionStorage solo se lee para migrar sesiones antiguas y se limpia
 * al guardar, al migrar y al cerrar sesión.
 */

export const AUTH_STORAGE_KEY = 'auth'

function defaultStorages() {
  return {
    local: typeof localStorage !== 'undefined' ? localStorage : null,
    session: typeof sessionStorage !== 'undefined' ? sessionStorage : null,
  }
}

function safeGet(storage, key) {
  try {
    return storage?.getItem(key) ?? null
  } catch {
    return null
  }
}

function safeSet(storage, key, value) {
  try {
    storage?.setItem(key, value)
    return true
  } catch {
    return false
  }
}

function safeRemove(storage, key) {
  try {
    storage?.removeItem(key)
  } catch {
    /* almacenamiento no disponible */
  }
}

/**
 * Parsea JSON de storage. Si el texto está corrupto devuelve null
 * y ejecuta onCorrupt (p. ej. limpiar la sesión).
 */
export function parseStoredJson(raw, onCorrupt) {
  if (raw == null || raw === '') return null
  try {
    const parsed = JSON.parse(raw)
    if (parsed == null || typeof parsed !== 'object') {
      onCorrupt?.()
      return null
    }
    return parsed
  } catch {
    onCorrupt?.()
    return null
  }
}

export function clearAuthStorage(storages = defaultStorages()) {
  safeRemove(storages.local, AUTH_STORAGE_KEY)
  safeRemove(storages.session, AUTH_STORAGE_KEY)
}

export function readAuth(storages = defaultStorages()) {
  const localRaw = safeGet(storages.local, AUTH_STORAGE_KEY)
  const sessionRaw = safeGet(storages.session, AUTH_STORAGE_KEY)

  if (localRaw) {
    const parsed = parseStoredJson(localRaw, () => clearAuthStorage(storages))
    if (parsed) {
      // Quedó un duplicado de la migración: se deja solo localStorage.
      if (sessionRaw) safeRemove(storages.session, AUTH_STORAGE_KEY)
      return parsed
    }
    // localStorage corrupto: clearAuthStorage ya limpió ambos.
    return null
  }

  if (!sessionRaw) return null

  const parsed = parseStoredJson(sessionRaw, () => clearAuthStorage(storages))
  if (!parsed) return null

  // Migración: sesiones viejas vivían en sessionStorage.
  safeSet(storages.local, AUTH_STORAGE_KEY, JSON.stringify(parsed))
  safeRemove(storages.session, AUTH_STORAGE_KEY)
  return parsed
}

export function writeAuth(userData, storages = defaultStorages()) {
  const serialized = JSON.stringify(userData)
  safeSet(storages.local, AUTH_STORAGE_KEY, serialized)
  // Nunca duplicar el JWT/usuario en sessionStorage.
  safeRemove(storages.session, AUTH_STORAGE_KEY)
}

export function readAccessToken(storages = defaultStorages()) {
  const auth = readAuth(storages)
  return auth?.access_token || null
}
