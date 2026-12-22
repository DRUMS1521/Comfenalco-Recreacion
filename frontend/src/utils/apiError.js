/**
 * Normaliza cualquier error de Axios / FastAPI a una frase en español.
 * Nunca devuelve un objeto ni un array: React solo recibe texto.
 */

const CAMPOS = {
  empresa: 'la empresa',
  fecha_evento: 'la fecha del evento',
  hora_inicio: 'la hora de inicio',
  hora_fin: 'la hora de finalización',
  ciudad: 'la ciudad',
  direccion: 'la dirección',
  cantidad_recreadores: 'la cantidad de recreadores',
  cantidad_personas: 'la cantidad de personas',
  tipo_publico: 'el tipo de público',
  tipo_servicio: 'el tipo de servicio',
  contacto: 'la persona de contacto',
  telefono_email: 'el teléfono o email',
  motivo: 'el motivo',
  nombre: 'el nombre',
  nit: 'el NIT',
  username: 'el usuario',
  email: 'el email',
  password: 'la contraseña',
  full_name: 'el nombre completo',
  cargo: 'el cargo',
  cliente: 'el cliente',
  proveedor_id: 'el proveedor',
  destinatario: 'el correo del destinatario',
}

const INGLES = [
  [/^internal server error$/i, 'El servidor no pudo completar la operación. Intenta de nuevo en unos minutos.'],
  [/^field required$/i, 'Falta un dato obligatorio.'],
  [/^value error,\s*/i, ''],
  [/^input should be a valid integer/i, 'El valor debe ser un número entero.'],
  [/^input should be a valid/i, 'El valor ingresado no es válido.'],
]

function limpiarTexto(valor) {
  if (valor == null) return ''
  let texto = String(valor).trim()
  if (!texto || texto === '[object Object]') return ''
  for (const [re, reemplazo] of INGLES) {
    if (re.test(texto)) {
      texto = texto.replace(re, reemplazo).trim()
      break
    }
  }
  if (/ARGUS_|SMTP_|\.env\b/i.test(texto)) {
    return 'La consulta de viáticos no está disponible porque falta completar la configuración del servicio. Contacta al administrador.'
  }
  return texto
}

function mensajeDeItemValidacion(item) {
  if (!item || typeof item !== 'object') return limpiarTexto(item)
  const campo = Array.isArray(item.loc) ? item.loc.filter((p) => p !== 'body' && typeof p === 'string').pop() : null
  const etiqueta = campo ? (CAMPOS[campo] || campo.replace(/_/g, ' ')) : null
  const bruto = limpiarTexto(item.msg || item.message || '')
  if (item.type === 'missing' || /^field required$/i.test(item.msg || '')) {
    return etiqueta ? `Indica ${etiqueta}.` : 'Falta un dato obligatorio.'
  }
  const nucleo = (etiqueta || '').replace(/^(la|el|los|las)\s/, '')
  if (bruto && etiqueta && nucleo && !bruto.toLowerCase().includes(nucleo)) {
    return `${etiqueta.charAt(0).toUpperCase()}${etiqueta.slice(1)}: ${bruto}`
  }
  return bruto || (etiqueta ? `Revisa ${etiqueta}.` : 'Hay un dato inválido en el formulario.')
}

export function parseApiError(detail) {
  if (detail == null) return ''
  if (typeof detail === 'string') return limpiarTexto(detail)
  if (Array.isArray(detail)) {
    const partes = detail.map(mensajeDeItemValidacion).filter(Boolean)
    if (!partes.length) return 'Hay datos inválidos en el formulario. Revísalos e intenta de nuevo.'
    if (partes.length === 1) return partes[0]
    return partes.slice(0, 3).join(' ')
  }
  if (typeof detail === 'object') {
    return limpiarTexto(detail.msg || detail.message || detail.detail || '')
  }
  return limpiarTexto(detail)
}

export function getErrorMessage(err, fallback = 'No se pudo completar la operación. Intenta de nuevo.') {
  if (!err) return fallback
  if (typeof err === 'string') return limpiarTexto(err) || fallback

  if (err.code === 'ECONNABORTED' || /timeout/i.test(err.message || '')) {
    return 'La solicitud tardó demasiado. Revisa tu conexión e intenta de nuevo.'
  }
  if (!err.response) {
    if (err.request || err.message === 'Network Error' || err.code === 'ERR_NETWORK') {
      return 'No hay conexión con el servidor. Revisa tu red e intenta de nuevo.'
    }
    return limpiarTexto(err.message) || fallback
  }

  const status = err.response.status
  const parsed = parseApiError(err.response.data?.detail ?? err.response.data?.message)

  if (parsed) return parsed
  if (status === 401) return 'Tu sesión expiró o las credenciales no son válidas.'
  if (status === 403) return 'No tienes permiso para realizar esta acción.'
  if (status === 404) return 'No se encontró el recurso solicitado.'
  if (status === 409) return 'La operación entra en conflicto con datos existentes.'
  if (status === 422) return 'Hay datos inválidos en el formulario. Revísalos e intenta de nuevo.'
  if (status >= 500) return 'El servidor no pudo completar la operación. Intenta de nuevo en unos minutos.'
  return fallback
}

export default getErrorMessage
