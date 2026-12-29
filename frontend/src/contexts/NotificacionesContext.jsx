import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../services/api'
import useAuth from '../hooks/useAuth'
import { destinoDeNotificacion, MAX_TOASTS, POLL_MS } from '../utils/notificaciones'

const NotificacionesContext = createContext(null)

export function NotificacionesProvider({ children }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [items, setItems] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [latestId, setLatestId] = useState(null)
  const [bandejaAbierta, setBandejaAbierta] = useState(false)
  const [pestana, setPestana] = useState('sin_leer')
  const [toasts, setToasts] = useState([])
  const [aperturaDestino, setAperturaDestino] = useState(0)
  const latestRef = useRef(null)
  const primedRef = useRef(false)
  const seenToastIds = useRef(new Set())

  const aplicarLista = useCallback((data) => {
    setItems(data.items || [])
    setUnreadCount(data.unread_count || 0)
    if (data.latest_id != null) {
      setLatestId(data.latest_id)
      latestRef.current = data.latest_id
    } else if (!primedRef.current) {
      latestRef.current = 0
      setLatestId(0)
    }
  }, [])

  const cargarBandeja = useCallback(async (soloNoLeidas = false) => {
    const { data } = await api.get('/notificaciones', {
      params: { solo_no_leidas: soloNoLeidas, limit: 30 },
    })
    aplicarLista(data)
    return data
  }, [aplicarLista])

  const empujarToasts = useCallback((nuevas) => {
    const frescas = (nuevas || [])
      .filter((n) => n && !n.leida && !seenToastIds.current.has(n.id))
      .sort((a, b) => a.id - b.id)
    if (!frescas.length) return
    frescas.forEach((n) => seenToastIds.current.add(n.id))
    setToasts((prev) => [...frescas, ...prev].slice(0, MAX_TOASTS))
  }, [])

  const pollEnVivo = useCallback(async () => {
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
    if (!primedRef.current) return
    const since = latestRef.current
    if (since == null) return
    const { data } = await api.get('/notificaciones', {
      params: { since_id: since, limit: 10 },
    })
    setUnreadCount(data.unread_count || 0)
    if (data.latest_id != null) {
      latestRef.current = data.latest_id
      setLatestId(data.latest_id)
    }
    if (data.items?.length) {
      empujarToasts(data.items)
      setItems((prev) => {
        const mapa = new Map()
        ;[...(data.items || []), ...prev].forEach((n) => mapa.set(n.id, n))
        return Array.from(mapa.values()).sort((a, b) => b.id - a.id).slice(0, 30)
      })
    }
  }, [empujarToasts])

  useEffect(() => {
    if (!user) {
      primedRef.current = false
      latestRef.current = null
      setItems([])
      setUnreadCount(0)
      setToasts([])
      return undefined
    }
    let cancelado = false
    ;(async () => {
      try {
        const data = await cargarBandeja(false)
        if (cancelado) return
        primedRef.current = true
        if (data.latest_id == null) latestRef.current = 0
      } catch {
        if (!cancelado) primedRef.current = true
        if (latestRef.current == null) latestRef.current = 0
      }
    })()
    const id = setInterval(() => {
      pollEnVivo().catch(() => {})
    }, POLL_MS)
    const alVisible = () => {
      if (document.visibilityState === 'visible') pollEnVivo().catch(() => {})
    }
    document.addEventListener('visibilitychange', alVisible)
    return () => {
      cancelado = true
      clearInterval(id)
      document.removeEventListener('visibilitychange', alVisible)
    }
  }, [user, cargarBandeja, pollEnVivo])

  const marcarLeida = useCallback(async (id) => {
    await api.patch(`/notificaciones/${id}/leer`)
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, leida: true } : n)))
    setUnreadCount((n) => Math.max(0, n - 1))
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const marcarTodas = useCallback(async () => {
    await api.post('/notificaciones/leer-todas')
    setItems((prev) => prev.map((n) => ({ ...n, leida: true })))
    setUnreadCount(0)
  }, [])

  const abrirDestino = useCallback(async (notif) => {
    if (!notif) return
    setBandejaAbierta(false)
    setToasts((prev) => prev.filter((t) => t.id !== notif.id))
    setAperturaDestino((n) => n + 1)
    navigate(destinoDeNotificacion(notif, user))
    try {
      if (!notif.leida) await marcarLeida(notif.id)
    } catch {
      /* la navegación no depende del marcado */
    }
  }, [marcarLeida, navigate, user])

  const cerrarToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const value = useMemo(() => ({
    items,
    unreadCount,
    latestId,
    bandejaAbierta,
    setBandejaAbierta,
    pestana,
    setPestana,
    toasts,
    aperturaDestino,
    cargarBandeja,
    marcarLeida,
    marcarTodas,
    abrirDestino,
    cerrarToast,
  }), [
    items, unreadCount, latestId, bandejaAbierta, pestana, toasts, aperturaDestino,
    cargarBandeja, marcarLeida, marcarTodas, abrirDestino, cerrarToast,
  ])

  return (
    <NotificacionesContext.Provider value={value}>
      {children}
    </NotificacionesContext.Provider>
  )
}

export default function useNotificaciones() {
  return useContext(NotificacionesContext)
}
