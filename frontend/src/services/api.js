import axios from 'axios'
import { clearAuthStorage, readAccessToken } from './authStorage'
import { limpiarChatTommy } from '../utils/asistenteStorage'

// En desarrollo se usa el proxy de Vite ('/api' -> http://localhost:8000): así la
// aplicación funciona igual desde localhost o desde la IP de la red (celular,
// tablet) sin depender del CORS. En producción VITE_API_URL apunta al backend.
const API_URL = import.meta.env.VITE_API_URL || '/api'

const api = axios.create({
  baseURL: API_URL,
  timeout: 20000,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use((config) => {
  const access_token = readAccessToken()
  if (access_token) {
    config.headers.Authorization = `Bearer ${access_token}`
  }
  return config
})

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      clearAuthStorage()
      limpiarChatTommy()
      window.dispatchEvent(new Event('auth:logout'))
    }
    // Timeout (ECONNABORTED) y errores de red se rechazan tal cual:
    // getErrorMessage / notify.apiError ya los traducen, y cada vista
    // apaga su spinner en finally para no dejar la UI colgada.
    return Promise.reject(err)
  }
)

export default api
