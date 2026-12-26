import { createContext, useCallback, useContext, useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  busquedaDesdeEstado,
  mezclarEstado,
  resolverEstadoUrl,
} from '../navigation/vistaUrl'

const VistaPanelContext = createContext(null)

export function VistaPanelProvider({ user, children }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const search = searchParams.toString()
  const estado = useMemo(() => resolverEstadoUrl(user, search), [user, search])

  useEffect(() => {
    if (!user) return
    const deseada = busquedaDesdeEstado(estado)
    if (search !== deseada) {
      setSearchParams(deseada, { replace: true })
    }
  }, [user, estado, search, setSearchParams])

  const navegar = useCallback((parcial = {}, opciones = {}) => {
    const mezclado = mezclarEstado(estado, parcial)
    const siguiente = resolverEstadoUrl(user, busquedaDesdeEstado(mezclado))
    const deseada = busquedaDesdeEstado(siguiente)
    if (deseada === search) return
    setSearchParams(deseada, { replace: Boolean(opciones.replace) })
  }, [estado, search, setSearchParams, user])

  const setTab = useCallback((vista) => {
    navegar({ vista })
  }, [navegar])

  const value = useMemo(() => ({
    estado,
    tab: estado.vista,
    setTab,
    navegar,
  }), [estado, setTab, navegar])

  return (
    <VistaPanelContext.Provider value={value}>
      {children}
    </VistaPanelContext.Provider>
  )
}

export function useVistaPanel() {
  const ctx = useContext(VistaPanelContext)
  if (!ctx) throw new Error('useVistaPanel debe usarse dentro de VistaPanelProvider')
  return ctx
}

export function useVistaPanelOpcional() {
  return useContext(VistaPanelContext)
}
